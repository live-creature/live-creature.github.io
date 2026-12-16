// Słownik angielski (D-33) — jedyne miejsce tekstów z ekranu i etykiet dostępności. Klucz to przestrzeń nazw
// widoku i nazwa napisu; wstawki `{nazwa}` wypełnia t() (i18n.js). Napisy zatwierdza użytkownik: całość w E10-02,
// a każdy nowy — w zadaniu, które go dodaje.
// Długość ma znaczenie: kroki łączenia gościa (status.step.*) mieszczą się w 22 znakach, bo tyle pokazuje pasek
// gościa przy 360 px (status-ui.js). Teksty sprzed wczytania modułów (ładowanie, brak JavaScriptu) stoją w index.html.

export const EN = Object.freeze({
  // Ekran startowy
  'start.tagline': 'Draw on your phone — your drawing comes alive on the big screen.',
  'start.create': 'Create a room',
  'start.play.name': 'Play',
  'start.play.text': 'Draw a creature and watch it come alive.',
  'start.duel.name': 'Duel',
  'start.duel.text': 'Draw a fighter and battle one on one.',
  'start.createNote': 'Create it on the computer or big screen everyone will watch.',
  'start.or': 'or',
  'start.codeLabel': 'Got a code from a friend?',
  'start.codePlaceholder': 'CODE',
  'start.join': 'Join',
  'start.emptyCode': "Enter the room code shown on the host's screen.",

  // Panel pokoju hosta
  'room.label': 'Room',
  'room.codeLabel': 'Room code',
  'room.codeMissing': "The room code doesn't exist yet",
  'room.qrPlaceholder': 'A QR code to scan with a phone will appear here',
  'room.qrLabel': "QR code with the link to room {code} — scan it with your phone's camera",
  'room.linkPlaceholder': 'The guest link will appear here',
  'room.linkLabel': 'Guest link',
  'room.copy': 'Copy',
  'room.copied': 'Copied',
  'room.selected': 'Selected',
  'room.copiedNews': 'Link copied.',
  'room.copyHint': 'The link is selected — copy it manually (Ctrl+C).',
  'room.localNote':
    "A phone can't open this computer's address. Open this page using the local network address (192.168…) shown by the server.",

  // Widok hosta
  'host.view': 'Host view',
  'host.stage': 'Creature stage',
  'host.animate': 'BRING TO LIFE',
  'host.animateWaiting': 'The button wakes up once the guest draws something.',
  'host.animateReady': "Bring the guest's drawing to life.",
  'host.hostSteers': "Click the creature to poke it. {animate} swaps it for the guest's current drawing.",
  'host.guestSteers': "The guest is controlling the creature. {animate} swaps it for the guest's current drawing.",
  'host.sheetHint': "The guest's drawing will appear here",
  'host.sheetLabel': "Guest's drawing",
  'host.creatureLabel': 'Animated creature',
  'host.modes': 'Modes',
  'host.size': 'Size',

  // Stery, zachowania i szturchnięcie — panel hosta i stery gościa
  'controls.title': 'Controls',
  'controls.label': 'Creature controls',
  'controls.host': 'host',
  'controls.guest': 'guest',
  'controls.granted': 'The host gave you the controls: pick a behavior or tap the creature.',
  'controls.returned': 'Controls are back with the host.',
  'behavior.title': 'Behavior',
  'behavior.idle': 'rest',
  'behavior.explorer': 'explorer',
  'behavior.follower': 'follow',
  'behavior.party': 'party',
  'poke.title': 'Poke',
  'poke.push': 'push',
  'poke.spring': 'spring',

  // Widok gościa
  'guest.view': 'Guest view',
  'guest.room': 'Room',
  'guest.fullscreen': 'Full screen',
  'guest.sheetHint': 'Draw a creature here',
  'guest.sheetLabel': 'Drawing sheet',
  'guest.creatureLabel': "Host's creature",
  'guest.tools': 'Drawing',
  'guest.pens': 'Pen and eraser',
  'guest.pen.thin': 'Thin pen',
  'guest.pen.medium': 'Medium pen',
  'guest.pen.thick': 'Thick pen',
  'guest.eraser': 'Eraser',
  'guest.undo': 'Undo',
  'guest.clear': 'Clear',
  'guest.keepDrawing': 'Keep drawing',
  'guest.clearTitle': 'Clear the whole drawing?',
  'guest.clearMessage': "All strokes will disappear and can't be brought back.",

  // Widok dołączania (E10-03): gość jeszcze nie zna trybu pokoju
  'join.hint': 'The room opens as soon as the host answers.',

  // Wczytywanie trybu (E10-05): moduł Pojedynku przychodzi dopiero przy wejściu w tryb
  'app.loading': 'Loading…',

  // Poczekalnia Pojedynku (E10-05)
  'duel.title': 'Duel',
  'duel.fighter': 'Your fighter',
  'duel.fighterHint': "You'll draw your fighter here.",
  'duel.arena': 'Arena',
  'duel.arenaHint': "The fight starts here once you're both ready.",

  // Wspólne kontrolki
  'dialog.cancel': 'Cancel',
  'drawer.close': 'Close',
  'sound.mute': 'Mute sound',

  // Stan połączenia
  'status.host.idle': 'Preparing room',
  'status.host.waiting': 'Waiting for guest',
  'status.host.connecting': 'Guest connecting…',
  'status.host.connected': 'Guest connected',
  'status.host.reconnecting': 'Reconnecting…',
  'status.host.disconnected': 'Disconnected',
  'status.host.error': 'Connection error',
  'status.guest.idle': 'Preparing connection',
  'status.guest.waiting': 'Waiting for host',
  'status.guest.connecting': 'Joining room…',
  'status.guest.connected': 'Connected',
  'status.guest.reconnecting': 'Reconnecting…',
  'status.guest.disconnected': 'Disconnected',
  'status.guest.error': "Couldn't connect",
  'status.step.server': 'Reaching server…',
  'status.step.answer': 'Waiting for host…',
  'status.step.path': 'Finding path to host…',
  'status.step.greeting': 'Greeting the host…',
  'status.route.relay': 'Relay',
  'status.route.direct': 'Direct',

  // Komunikaty o połączeniu: działania i treść
  'action.retry': 'Try again',
  'action.reconnect': 'Reconnect',
  'action.change-code': 'Enter another code',
  'action.reload': 'Refresh page',
  'notice.signaling.title': "Can't reach the server",
  'notice.signaling.text': 'Check your internet connection and try again.',
  'notice.library.title': "Couldn't load the connection",
  'notice.library.text': "Refresh the page. If that doesn't help, check your internet.",
  'notice.unsupported.title': "This browser doesn't support connections",
  'notice.unsupported.text': 'Open the page in an up-to-date Chrome or Edge.',
  'notice.p2p-failed.title': 'The network is blocking the connection',
  'notice.p2p-failed.text':
    "The host is responding, but the network won't let the connection through — this happens on work and school " +
    'networks. Try a different network on one side, e.g. mobile data instead of Wi-Fi.',
  'notice.protocol.title': 'Different app versions',
  'notice.protocol.text': 'Refresh the page on both devices so they run the same version.',
  'notice.internal.title': 'Something went wrong',
  'notice.internal.text': 'Try again. If it keeps happening, refresh the page.',
  'notice.host-signaling.title': "Couldn't create the room",
  'notice.host-signaling.text': "Can't reach the server. Check your internet connection and try again.",
  'notice.room-code-taken.title': "Couldn't create the room",
  'notice.room-code-taken.text': "Couldn't reserve a room code. Try again.",
  'notice.invalid-code.title': "That's not a room code",
  'notice.invalid-code.text': "The code has 4 characters — copy it from the host's screen.",
  'notice.room-not-found.title': 'No such room',
  'notice.room-not-found.text': "Check the code on the host's screen. If the host closed the tab, ask for a new code.",
  'notice.room-busy.title': 'The room is full',
  'notice.room-busy.text': "Someone else is already drawing in this room — there's space for one guest.",
  'notice.no-answer.title': "The host isn't responding",
  'notice.no-answer.text':
    "The room exists, but the host's page isn't responding — maybe the computer went to sleep. Ask the host to " +
    'come back to the room, then try again.',
  'notice.handshake.title': "The host isn't responding",
  'notice.handshake.text': "The connection opened, but the host didn't reply. Try again in a moment.",
  'notice.room-closed.title': 'The host closed the room',
  'notice.room-closed.text': 'To keep drawing together, ask the host for a new code.',
  'notice.room-gone.title': 'The room is gone',
  'notice.room-gone.text':
    'The host closed the page or lost internet. Your drawing is still on this device — reconnect when the host is ' +
    'back, or enter a new code if you get one.',
  'notice.disconnected.title': 'Connection lost',
  'notice.disconnected.text': 'Your drawing is still on this device. Reconnect and the host will see it again.',
  'notice.unknown-mode.title': 'Unknown game mode',
  'notice.unknown-mode.text':
    "This room uses a game mode this app doesn't know. Refresh the page to get the latest version.",
  'notice.mode-load.title': "Couldn't load the game",
  'notice.mode-load.text': 'Check your internet connection and refresh the page.',
});
