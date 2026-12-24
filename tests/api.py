"""Exercise a running Docker installation using only the Python standard library."""
import concurrent.futures
import http.cookiejar
import json
import os
import time
import urllib.error
import urllib.request
import uuid

BASE = os.environ.get("CARIOCA_URL", "http://127.0.0.1:8080")


class Client:
    def __init__(self, status=200):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.session = self.call("session", status=status)
        self.csrf = self.session.get("csrf")

    def call(self, path, data=None, status=200, csrf=True):
        headers = {}
        if csrf and hasattr(self, "csrf"):
            headers["X-CSRF-Token"] = self.csrf
        body = None
        if data is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(data).encode()
        request = urllib.request.Request(f"{BASE}/api/{path}", body, headers)
        try:
            result = self.opener.open(request, timeout=10)
        except urllib.error.HTTPError as error:
            result = error
        with result:
            value = json.load(result)
            expected = (status,) if isinstance(status, int) else status
            assert result.status in expected, (path, expected, result.status, value)
            self.status = result.status
            if self.status == 429:
                assert 1 <= int(result.headers["Retry-After"]) <= 60
            assert result.headers["Cache-Control"] == "no-store"
            return value


def envelope(state, payload=None, kind=None):
    return {"action_id": uuid.uuid4().hex, "expected_version": state["version"],
            "payload": payload or {}, "type": kind}


def table(clients, rule):
    host = clients[0]
    state = host.call("rooms", {"name": "Anfitrión", "icon": "♠", "key": os.getenv("CREATE_ROOM_KEY", "")})
    room = f"rooms/{state['id']}"
    rules = {**state["rules"], **rule}
    host.call(room + "/settings", envelope(state, rules))
    for index, client in enumerate(clients[1:], 2):
        joined = client.call("rooms/join", {"name": f"Jugador {index}", "icon": "♥", "code": state["code"]})
        assert joined["id"] == state["id"]
    state = host.call(room)
    return room, state


def main():
    clients = [Client() for _ in range(6)]
    host, guest = clients[:2]
    assert host.call("health")["ok"]
    cookie = next(c for c in host.jar if c.name == "carioca_guest")
    assert cookie.has_nonstandard_attr("HttpOnly") and cookie.get_nonstandard_attr("SameSite") == "Strict"
    assert "🦊" in host.call("session")["avatars"]
    room, state = table(clients, {"capacity": 6, "rounds": [["trio"]]})
    stranger = Client()
    stranger.call(room, status=403)
    host.call(room + "/start", envelope(state), status=403, csrf=False)
    guest.call(room + "/start", envelope(state), status=403)
    host.call(room + "/settings", envelope(state, {**state["rules"], "copies": 1}), status=422)
    state = host.call(room + "/start", envelope(state))
    assert state["status"] == "playing" and state["game"]["deckCount"] == 87
    host.call(room + "/settings", envelope(state, state["rules"]), status=409)
    views = [client.call(room) for client in clients]
    private_ids = []
    for view in views:
        hand = view["game"]["hand"]
        assert len(hand) == 12
        assert all(set(p) == {"id", "name", "icon", "connected", "out", "remaining", "seconds"} for p in view["players"])
        private_ids.extend(card["id"] for card in hand)
    assert len(set(private_ids)) == 72
    turn = next(i for i, view in enumerate(views) if view["you"] == state["game"]["turn"])
    actor = clients[turn]
    draw = envelope(state, {"source": "deck"}, "draw")
    guest.call(room + "/actions", draw, status=403)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: actor.call(room + "/actions", draw), range(2)))
    assert responses[0]["appliedVersion"] == responses[1]["appliedVersion"]
    assert all(len(r["game"]["hand"]) == 13 for r in responses)
    g = actor.call(room)
    h = g["game"]["hand"]
    actor.call(room + "/actions", envelope(state, {"source": "deck"}, "draw"), status=409)
    actor.call(room + "/actions", envelope(g, {"card": 9999}, "discard"), status=422)
    discarded = next(c for c in h if not c["wild"])
    now = actor.call(room + "/actions", envelope(g, {"card": discarded["id"]}, "discard"))
    assert now["game"]["turn"] != g["you"] and now["game"]["discard"] == discarded
    assert len(now["game"]["hand"]) == 12
    events = guest.call(room + "/events?after=" + str(state["version"]))
    assert [event["type"] for event in events["events"]] == ["draw", "discard"]
    assert "card" not in events["events"][0]
    resume = actor.call("session")
    assert resume["room"] == state["id"] and actor.call(room)["game"]["hand"] == now["game"]["hand"]
    for route in ["/", "/css/game.css", "/js/game.js", "/decks.php", "/sounds.php", "/assets/sounds/draw.mp3"]:
        with urllib.request.urlopen(BASE + route, timeout=10) as result:
            assert result.status == 200
            if route == "/sounds.php":
                sounds = json.load(result)
                assert "music" in sounds
                assert set(sounds["events"]) == {"draw", "discard", "meld", "add_to_meld", "start", "round_started", "error", "absence"}
            if route == "/decks.php":
                decks = json.load(result)
                pack = decks["default"]
                assert decks["english"]["aspect_ratio"] == [2, 3]
                assert pack["aspect_ratio"] == [7, 10]
                assert len(decks["english"]["faces"]) == 53
                assert set(decks["english"]["jokers"]) == set("HSDC")
                assert len(pack["faces"]) == 53
                assert len(pack["contrast"]) == 26
                assert set(pack["jokers"]) == set("HSDC")
                assert set(pack["backs"]) == set(pack["contrast_backs"]) == {"red", "blue", "orange", "green"}
    for route in ["/.env", "/src/bootstrap.php", "/custom-assets/"]:
        try:
            urllib.request.urlopen(BASE + route, timeout=10)
        except urllib.error.HTTPError as error:
            assert error.code in (403, 404)
        else:
            raise AssertionError(route + " is public")
    print("API: six players, CSRF, roles, frozen rules, privacy, concurrent retries, discard, reconnection and static assets")

    room, setup = table([host, guest], {"capacity": 2, "seconds": 10, "rounds": [["trio"], ["run"]]})
    start = host.call(room + "/start", envelope(setup))
    deadline = time.monotonic() + 26
    while time.monotonic() < deadline:
        state = host.call(room)
        if state["game"]["phase"] == "round_finished":
            break
        time.sleep(1)
    assert state["game"]["phase"] == "round_finished"
    result = state["game"]["results"][0]
    assert result["winner"] == start["you"] and result["reason"] == "abandono"
    restored = guest.call(room)
    assert restored["game"]["hand"] == []
    guest.call(room + "/actions", envelope(restored, kind="next_round"), status=403)
    new_round = host.call(room + "/actions", envelope(restored, kind="next_round"))
    assert new_round["game"]["round"] == 1 and len(guest.call(room)["game"]["hand"]) == 12
    assert new_round["game"]["dealId"] != start["game"]["dealId"]
    print("API: expired absence, round loss, late recovery and next deal")


if __name__ == "__main__":
    main()
