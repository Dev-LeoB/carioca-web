<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#112b24">
    <title>Carioca • Mesa de cartas</title>
    <link rel="stylesheet" href="/css/game.css">
    <script type="module" src="/js/game.js"></script>
</head>
<body>
<header class="top">
    <a class="brand" href="/" aria-label="Carioca, inicio"><span aria-hidden="true">♠</span> Carioca</a>
    <nav id="table-options" aria-label="Opciones">
        <button type="button" class="nav-button music-toggle muted" aria-label="Activar música" data-tooltip="Activar música" hidden><span aria-hidden="true">♫</span></button>
        <button id="score-button" class="nav-button" aria-label="Puntos" data-tooltip="Puntos" hidden><span aria-hidden="true">☷</span></button>
        <button id="help-button" class="nav-button" aria-label="Ayuda" data-tooltip="Ayuda"><span aria-hidden="true">?</span></button>
        <button id="settings-button" class="nav-button" aria-label="Ajustes" data-tooltip="Ajustes"><span aria-hidden="true">⚙</span></button>
        <button id="leave-button" class="nav-button" aria-label="Salir" data-tooltip="Salir" hidden><span aria-hidden="true">⇥</span></button>
    </nav>
</header>
<main>
    <section id="menu" class="welcome">
        <div class="welcome-copy">
            <div class="hero-cards" aria-hidden="true">
                <img src="/assets/cards/default/faces/QH.webp" alt="">
                <img src="/assets/cards/default/faces/AS.webp" alt="">
                <img src="/assets/cards/default/faces/KD.webp" alt="">
            </div>
            <h1>Carioca</h1>
            <p>Reúne a tus amigos alrededor de la mesa.</p>
        </div>
        <form id="profile" class="panel">
            <div id="session-error" role="alert" hidden>
                <p></p><button type="button" id="retry-session">Reintentar</button>
            </div>
            <div class="profile-create">
                <button id="avatar-button" class="avatar profile-avatar" type="button" aria-label="Elegir avatar" aria-expanded="false" aria-controls="avatars"></button>
                <div id="avatars" class="avatar-grid" aria-label="Avatares disponibles" hidden></div>
                <label for="name">Nombre</label>
                <input id="name" name="name" maxlength="24" required autocomplete="nickname" placeholder="Escribe tu nombre">
                <label for="create-key" hidden>Clave para crear salas</label>
                <input id="create-key" type="password" autocomplete="off" hidden>
                <button class="primary" id="create" type="submit" disabled>Crear sala</button>
            </div>
            <div class="profile-join">
                <label for="code">Código de invitación</label>
                <input id="code" name="code" maxlength="9" inputmode="numeric" autocomplete="off" placeholder="Código numérico">
                <button id="join" disabled type="submit" formnovalidate>Unirse a sala</button>
            </div>
        </form>
    </section>
    <section id="lobby" class="panel lobby" hidden>
        <h1>Sala de espera</h1>
        <div class="room-code"><span id="room-code"></span><button id="copy-code">Copiar código</button></div>
        <h2>Jugadores <span id="capacity"></span></h2>
        <ul id="players"></ul>
        <details>
            <summary>Reglas de la partida</summary>
            <p id="rule-summary"></p>
            <button id="room-settings" hidden>Editar reglas</button>
        </details>
        <button class="primary" id="start" hidden>Iniciar partida</button>
    </section>
    <section id="table" hidden aria-label="Mesa de Carioca">
        <div class="table-status">
            <div id="round-label"></div>
            <button type="button" class="nav-button music-toggle muted" aria-label="Activar música" data-tooltip="Activar música" hidden><span aria-hidden="true">♫</span></button>
            <button id="options-toggle" type="button" aria-label="Opciones de partida" aria-controls="table-options" aria-expanded="false">☰</button>
            <h1 id="contract"></h1>
            <p id="turn-label" aria-live="polite"></p>
        </div>
        <div id="board-shell">
            <p id="last-play" aria-live="polite" hidden></p>
            <div id="felt" class="felt" tabindex="0" aria-label="Tablero de juego">
                <div id="opponents" aria-label="Rivales"></div>
                <div id="public-melds" class="groups" aria-label="Combinaciones de rivales"></div>
                <div class="piles">
                    <div><button id="deck" class="card pile" aria-label="Mazo de robo"></button><span id="deck-label"></span></div>
                    <div><button id="discard" class="card pile" aria-label="Descarte"></button><span>Descarte</span></div>
                </div>
                <div id="own-melds" class="groups" aria-label="Tus combinaciones"></div>
            </div>
            <button id="board-more" type="button" aria-controls="felt" hidden>Más abajo ↓</button>
        </div>
        <div class="hand-zone">
            <div class="hand-head"><div class="hand-identity"><span id="hand-avatar" class="avatar" aria-hidden="true"></span><span id="hand-label">Tu mano</span></div>
                <div id="sort-hand" role="group" aria-label="Ordenar la mano">
                    <span>Ordenar</span>
                    <button type="button" data-sort="rank" aria-pressed="false">Por valor</button>
                    <button type="button" data-sort="suit" aria-pressed="false">Por palo</button>
                </div>
                <div id="hand-buttons" hidden>
                    <button id="scroll-left" aria-label="Ver cartas anteriores" hidden>«</button>
                    <button id="scroll-right" aria-label="Ver cartas siguientes" hidden>»</button>
                    <button id="move-left" title="Mover la carta seleccionada hacia la izquierda" aria-label="Mover carta a la izquierda">‹</button>
                    <button id="move-right" title="Mover la carta seleccionada hacia la derecha" aria-label="Mover carta a la derecha">›</button>
                </div>
            </div>
            <div id="hand" tabindex="0" aria-label="Tu mano de cartas"></div>
            <div id="hand-scroll-indicator" aria-hidden="true" hidden><span></span></div>
            <div id="choice" hidden><label for="partition">Agrupación</label> <select id="partition"></select></div>
            <p id="action-note" aria-live="polite"></p>
            <div id="actions" aria-label="Acciones del turno"></div>
        </div>
    </section>
    <p id="message" role="status" aria-live="polite"></p>
</main>
<dialog id="settings" aria-labelledby="settings-title">
    <form method="dialog">
        <h2 id="settings-title">Ajustes</h2>
        <div id="preferences"></div>
        <div class="dialog-actions"><button id="reset" type="button">Restablecer</button><button class="primary">Listo</button></div>
    </form>
</dialog>
<dialog id="help">
    <form method="dialog">
        <h2>Cómo jugar</h2>
        <p>En tu turno, elige el mazo o el descarte y pulsa Robar. Pulsa Preparar bajada y toca cada carta para marcarla o desmarcarla. Cuando completes los grupos de la ronda, pulsa Bajar jugada.</p>
        <p>En turnos posteriores a tu bajada, puedes agregar cartas a grupos compatibles. Selecciona una carta y el grupo de destino. El doble toque agrega la carta al primer grupo compatible o la descarta si no encaja. Usa Terminar turno para descartar explícitamente.</p>
        <p>Arrastra hacia un lado para recorrer la mano o hacia arriba para mover una carta al tablero. Mantén presionada una carta antes de arrastrarla para reordenarla. Ordena por valor o por palo para colocar también los próximos robos. Al mover una carta a mano, las nuevas irán al final hasta que vuelvas a ordenar. Usa Tab y las flechas para recorrer las cartas, Enter o Espacio para seleccionar y Escape para cancelar. Gana la ronda quien vacía su mano. El menor total de puntos gana la partida.</p>
        <button class="primary">Cerrar</button>
    </form>
</dialog>
<dialog id="editor">
    <form id="rule-form">
        <h2>Reglas de la sala</h2>
        <div id="rule-fields"></div>
        <div class="dialog-actions"><button type="button" data-close>Cerrar</button><button class="primary">Guardar</button></div>
        <p id="editor-error" role="status"></p>
    </form>
</dialog>
<dialog id="scores">
    <form method="dialog">
        <h2 id="scores-title">Puntuaciones</h2>
        <p id="result-label"></p>
        <p id="round-wait" hidden>El anfitrión inicia la siguiente ronda.</p>
        <div id="score-list"></div>
        <div class="dialog-actions">
            <button>Cerrar</button><button type="button" id="next-round" class="primary" hidden>Siguiente ronda</button>
            <button type="button" id="rematch" class="primary" hidden>Volver a la sala</button>
        </div>
    </form>
</dialog>
<dialog id="group-detail">
    <form method="dialog">
        <h2>Combinación</h2><div id="group-cards"></div><button class="primary">Cerrar</button>
    </form>
</dialog>
</body>
</html>
