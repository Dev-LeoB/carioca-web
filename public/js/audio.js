import {preferences, read, store} from './ui.js';

const buttons = document.querySelectorAll('.music-toggle');
let effects = {}, level = 1, unlocked = false;
let music, inRoom = false, starting = false;
let enabled = read('carioca-music',false) === true;

function updateButtons() {
    const playing = music && !music.paused;
    for (const button of buttons) {
        button.hidden = !music || !inRoom;
        const label = playing ? 'Silenciar música' : 'Activar música';
        button.setAttribute('aria-label',label);
        button.dataset.tooltip = label;
        button.classList.toggle('muted',!playing);
    }
}

export function syncMusic(active) {
    inRoom = active;
    if (!music) return;
    music.volume = Math.max(0, Math.min(1, preferences.musicVolume));
    if (!active || !enabled || document.hidden) {
        music.pause();
        if (!active && music.readyState) music.currentTime = 0;
    } else if (unlocked && music.paused && !starting) {
        starting = true;
        music.play().catch(error => {
            // Some browsers need another user gesture after restoring a session.
            if (error.name === 'NotAllowedError') unlocked = false;
            else if (error.name !== 'AbortError') music = null;
        }).finally(() => { starting = false; updateButtons(); });
    }
    updateButtons();
}

export async function loadAudio() {
    const manifest = await fetch('/sounds.php',{cache:'no-store'}).then(response => response.json());
    effects = manifest.events;
    level = manifest.volume;
    if (!manifest.music) return false;
    music = new Audio();
    music.preload = 'none';
    music.loop = true;
    music.src = manifest.music;
    for (const button of buttons) {
        button.onclick = () => {
            if (!music) return;
            enabled = music.paused;
            unlocked = true;
            store('carioca-music',enabled);
            syncMusic(inRoom);
        };
    }
    document.addEventListener('visibilitychange',() => syncMusic(inRoom));
    return true;
}

function unlock(event) {
    if (unlocked || event.target.closest?.('.music-toggle')) return;
    unlocked = true;
    syncMusic(inRoom);
}
document.addEventListener('pointerdown',unlock);
document.addEventListener('keydown',unlock);

export function sound(type) {
    if (!preferences.sound || !unlocked || !effects[type]) return;
    const audio = new Audio(effects[type]);
    audio.volume = Math.max(0,Math.min(1,preferences.volume*level));
    audio.play().catch(() => {});
}
