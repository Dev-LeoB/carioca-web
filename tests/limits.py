"""Run with an isolated, temporary database from the project root.

PORT=18082 docker compose -p carioca-limits -f compose.yaml -f tests/compose.limits.yaml up -d --build --force-recreate --wait
CARIOCA_URL=http://127.0.0.1:18082 python3 tests/limits.py
docker compose -p carioca-limits -f compose.yaml -f tests/compose.limits.yaml down
"""
from concurrent.futures import ThreadPoolExecutor
import time

from api import Client, envelope


def main():
    with ThreadPoolExecutor(max_workers=5) as pool:
        clients = list(pool.map(lambda _: Client(status=(200, 503)), range(5)))
        admitted = [client for client in clients if client.status == 200]
        assert len(admitted) == 3
        assert all(c.session["requiresKey"] for c in admitted)
        guest = admitted.pop()
        assert guest.call("session")["csrf"] == guest.csrf
        profile = {"name": "Prueba", "icon": "♠"}
        guest.call("rooms", profile, status=403)
        creator = {**profile, "key": "local-test-key"}
        results = list(pool.map(lambda c: c.call("rooms", creator, (200, 503)), admitted))
        assert sorted(c.status for c in admitted) == [200, 503]
        host, room = next((c, r) for c, r in zip(admitted, results) if c.status == 200)
        assert len(room["code"]) == 7 and "key" not in room
        code = room["code"]
        host.call("rooms/" + room["id"] + "/leave", envelope(room))
        room = host.call("rooms", creator)
        assert len(room["code"]) == 7
        if time.time() % 60 > 58:
            time.sleep(2)
        joined = guest.call("rooms/join", {**profile, "code": room["code"]})
        guest.call("rooms/join", {**profile, "code": code}, status=429)
        path = "rooms/" + room["id"]
        started = host.call(path + "/start", envelope(joined))
        guest.call(path + "/leave", envelope(started))
        host.call(path + "/leave", envelope(host.call(path)))
        host.call(path, status=404)
    print("Limits: concurrent sessions and rooms, creation key, room reuse, join throttle")
    time.sleep(62)
    host.call("rooms/" + room["id"], status=401)
    assert Client().csrf
    print("Limits: idle sessions expire and release capacity")


if __name__ == "__main__":
    main()
