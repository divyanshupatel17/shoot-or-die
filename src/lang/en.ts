const en = {
  name: 'English',
  play: 'Play', solo: 'Solo', street: 'Street', friends: 'Friends',
  soloInfo: 'Enemies walk into your real street. Shoot first.',
  streetInfo: 'Real people glow green. Shoot and they turn red. Only play with people who said yes.',
  friendsInfo: '1v1 on the same Wi-Fi. You hit them, their phone screams.',
  w0: 'Real', w1: 'Ghost', w2: 'Blocks', w3: 'Zombie', w4: 'Comic',
  w0i: 'Your street. Everyone is armed.', w1i: 'Lights out. Something is watching.', w2i: 'Your street, rebuilt in cubes.', w3i: 'They are slow. There are many.', w4i: 'You are in the comic now.',
  today: "Today's shot", todayInfo: 'Same world and gun for everyone', best: 'Best', days: '{n} day streak',
  beat: '{name} scored {n}. Beat it.', beatMe: 'Beat me',
  share: 'Share', again: 'Again', home: 'Home', done: 'Done', reset: 'Reset', resume: 'Resume', end: 'End round', close: 'Close', copied: 'Link copied',
  kills: 'kills', accuracy: 'accuracy', heads: 'headshots', combo: 'best combo', newBest: 'New best',
  down: 'You are down', backIn: 'Back in {n}', shotDown: 'Shot', won: 'You win', lost: 'You lose', draw: 'Draw',
  reloading: 'Reloading', healing: 'Healing', alone: 'Nobody around. Sending bots.', look: 'Look where you walk',
  loading: 'Loading', loadCam: 'Opening camera', loadFind: 'Loading person finder', loadWarm: 'Warming up',
  f0: 'Robot', f1: 'Ghost', f2: 'Blocker', f3: 'Zombie', f4: 'Robot',
  fullScreen: 'Full screen', exitFull: 'Exit full screen', install: 'Install', installInfo: 'Opens full screen from your home screen', iosFull: 'iPhone only hides the browser bars when you open the game from its own icon.', iosSteps: 'Tap Share, then Add to Home Screen.', menuSteps: 'Open the browser menu, then tap Install app or Add to Home screen.',
  settings: 'Settings', yourName: 'Your name', language: 'Language', buttons: 'Move and resize buttons', lookSpeed: 'Look speed', gyro: 'Move phone to aim', assist: 'Aim assist',
  finder: 'Person finder', fast: 'Fast', sharp: 'Sharp', finderInfo: 'Sharp sees people better but needs a strong phone and 12 MB more.',
  graphics: 'Graphics', auto: 'Auto', saver: 'Battery saver', max: 'Max', sfx: 'Effects', voice: 'Voices', swear: 'Swearing', bleep: 'Bleeped', full: 'Full', off: 'Off',
  vibrate: 'Vibration', shake: 'Screen shake', roastMe: 'Roast me', location: 'Share my location with my opponent', size: 'Size', lefty: 'Left-handed', dragHint: 'Drag a button to move it',
  nearby: 'On this Wi-Fi', searching: 'Nobody yet. Scan this with the other phone:', invite: 'Challenge', asks: '{name} wants a 1v1', accept: 'Accept', waiting: 'Waiting for {name}', gone: '{name} left',
  noServer: 'Nearby play needs the game server running on this Wi-Fi.', onlyTwo: 'Works best with only the two of you in view.',
  noCam: 'Play without camera', retry: 'Try again',
  camHttps: 'The camera only works on an https address.', camBlocked: 'Camera is blocked. Allow it in the browser settings, then try again.', camNone: 'No camera found.', camBusy: 'Another app is using the camera. Close it and try again.', finderFail: 'The person finder could not start.',
};
export type Pack = typeof en;
/** Lines for the score card, worst round to best. */
export const roasts = {
  none: ['Zero kills. The bots felt bad and left.', 'You came. You saw. That was it.', 'Peaceful protest, or were you trying?'],
  miss: ['{acc}% accuracy. The sky never stood a chance.', '{shots} bullets. The trees are filing a complaint.', 'Great shooting. Shame about the direction.'],
  quick: ['Gone in {s} seconds. Loading took longer.', 'You lasted {s} seconds. A sneeze had more plot.'],
  reload: ['{n} reloads. Is the gun ok or are you nervous?'],
  mid: ['Not bad. Not good. Very you.', '{k} kills. Your mum will say well done.', 'Solid. In a side character way.'],
  good: ['{k} kills. Somebody has been practising instead of sleeping.', 'Ok, that was cold.', 'They are asking for your phone model.'],
  great: ['{k} kills. Go outside. Oh wait.', 'Main character confirmed.', 'x{c} combo. This is why they have a group chat about you.'],
  won: ['You won. Screenshot it before the rematch.'], lost: ['You lost to {name}. In person. In public.'],
};
export type Roasts = typeof roasts;
export default en;
