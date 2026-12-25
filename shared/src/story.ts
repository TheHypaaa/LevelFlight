/**
 * What people say on the radio during the campaign. The words here are the ones on the screen, and `assets/radio/campaign.py`
 * speaks them. After changing a line, run that script again, or it stays silent.
 */

/** Who speaks, and the name shown with their words. */
export const VOICES = {
  base: 'Resolute', mako: 'Mako', juno: 'Juno', tanker: 'Camel', bomber: 'Anvil',
  reaper: 'Reaper', cobra: 'Cobra', comet: 'Comet', wraith: 'Wraith',
} as const;
export type VoiceId = keyof typeof VOICES;

const line = (who: VoiceId, text: string): [who: VoiceId, text: string] => [who, text];
export const STORY = {
  launch1: line('base', 'Good morning, this is Resolute. Full power, then launch when you are ready.'),
  launch2: line('base', 'Nice and clean. Follow the rings and get a feel for the jet.'),
  launch3: line('base', 'Now some practice. Two target drones, north of you. Shoot them down.'),
  launch4: line('base', 'Good shooting. Wait. New contact, and it is not one of ours.'),
  launch5: line('base', 'It is armed. You are cleared to fire.'),
  launch6: line('base', 'That was a scout. Somebody is looking for us. Come home.'),
  launch7: line('base', 'Welcome back. Get some sleep. Tomorrow will be busy.'),

  patrol1: line('base', 'Patrol, this is Resolute. Follow the coast north and tell us what you see.'),
  patrol2: line('mako', 'Mako here. I am on your wing.'),
  patrol3: line('juno', 'Juno, on the other side. Lovely evening for it.'),
  patrol4: line('mako', 'Contacts! Three of them, coming in fast!'),
  patrol5: line('base', 'They are hostile. Defend yourselves.'),
  patrol6: line('juno', 'More of them, from the east! Where do they all come from?'),
  patrol7: line('base', 'There is an enemy carrier out there, the Vanguard. Come home. We have work to do.'),

  reaper1: line('base', 'We lost a patrol over this reef. Find out what happened.'),
  reaper2: line('juno', 'There is nothing here. Only smoke on the water.'),
  reaper3: line('reaper', 'You should have stayed on your ship.'),
  reaper4: line('base', 'That is Reaper, one of their four aces. Reaper shoots from far away. Get in close.'),
  reaper5: line('reaper', 'Lucky shot. You will not get another.'),
  reaper6: line('reaper', 'Vanguard, I could use some help here.'),
  reaper7: line('reaper', 'Impossible. I am going down.'),
  reaper8: line('mako', 'You got an ace! Did everybody see that?'),

  blackout1: line('base', 'Their radar watches the whole strait. Put it out, and the launchers around it go half blind.'),
  blackout2: line('mako', 'Stay low until you are close.'),
  blackout3: line('base', 'The radar is down. The command bunker is next, south of the city.'),
  blackout4: line('juno', 'That bunker is thick. Use the heaviest thing you carry.'),
  blackout5: line('base', 'Bunker destroyed. Their fighters are up. Get out of there!'),
  blackout6: line('base', 'You are clear. Their whole coast just went dark.'),

  canyon1: line('base', 'There are launchers all over the plateau. Stay down in the canyon and they cannot see you.'),
  canyon2: line('base', 'You are too high! Get down!'),
  canyon3: line('base', 'Missile launch! They have seen you!'),
  canyon4: line('base', 'You are through. The launchers are behind you.'),
  canyon5: line('cobra', 'Nobody flies my canyon without asking.'),
  canyon6: line('base', 'It is Cobra, deadly with the gun. Keep your distance.'),
  canyon7: line('cobra', 'Is that all you have got? Come closer!'),
  canyon8: line('cobra', 'Now you have made me angry.'),
  canyon9: line('cobra', 'Good fight. That was a good fight.'),
  canyon10: line('base', 'Cobra is down. Two aces to go.'),

  shield1: line('base', 'This is no drill. Enemy jets are coming for the ship. Launch, launch!'),
  shield2: line('mako', 'Stop them before they get close enough to fire.'),
  shield3: line('base', 'Second wave! Drones, low over the water!'),
  shield4: line('base', 'We are hit! Fire on the deck. Keep them away from us!'),
  shield5: line('juno', 'Here comes the last wave. Everything they have.'),
  shield6: line('base', 'The sky is clear. You saved three thousand people today.'),

  escort1: line('bomber', 'Escort, this is Anvil. We see you. Stay close, it is a dark night.'),
  escort2: line('base', 'Fighters ahead. Keep them off the bomber.'),
  escort3: line('bomber', 'We are taking fire! Get them off us!'),
  escort4: line('bomber', 'Target in sight. Stay with us a little longer.'),
  escort5: line('bomber', 'Bombs away. Thank you for the company.'),
  escort6: line('comet', 'You burn my airfield, and think you can just fly home?'),
  escort7: line('base', 'That is Comet, high above you. Turn into the attack.'),
  escort8: line('comet', 'Too slow!'),
  escort9: line('comet', 'I am hit. I cannot hold it.'),
  escort10: line('bomber', 'Anvil is safe. We owe you one.'),

  haul1: line('base', 'This is the long one. You cannot get there and back on what is in your tank. Find the tanker first.'),
  haul2: line('tanker', 'Camel here, with plenty for everyone. Come up behind me, nice and slow.'),
  haul3: line('tanker', 'That will do. Good hunting.'),
  haul4: line('base', 'Their fuel depot lies to the east, behind the mountains. Burn it.'),
  haul5: line('juno', 'Snow, rocks and guns. I love this job.'),
  haul6: line('base', 'What a fire! We can see it from here. Fighters are on their way to you.'),
  haul7: line('base', 'Turn west and come home. The Vanguard will run dry without that depot.'),

  wraith1: line('base', 'The last ace hunts at night. Nobody has met Wraith and come back to tell us.'),
  wraith2: line('juno', 'I do not like this. My radar is empty.'),
  wraith3: line('mako', 'Two contacts! No, wait. It is a trap!'),
  wraith4: line('wraith', 'Behind you.'),
  wraith5: line('base', 'Wraith is almost invisible. We will mark the spot whenever we get a glimpse.'),
  wraith6: line('wraith', 'You see only what I let you see.'),
  wraith7: line('wraith', 'So you are the one they all talk about.'),
  wraith8: line('base', 'All four aces are gone. The way to the Vanguard is open.'),

  vanguard1: line('base', 'This is it. The Vanguard is hiding in the storm. Everyone who can fly is with you.'),
  vanguard2: line('mako', 'Right beside you, as always.'),
  vanguard3: line('base', 'Two destroyers guard her. Sink one to open a gap.'),
  vanguard4: line('juno', 'There she is! Give her everything!'),
  vanguard5: line('reaper', 'Did you think I had drowned?'),
  vanguard6: line('mako', 'Reaper? You have got to be kidding me.'),
  vanguard7: line('base', 'She is burning! Do not stop now!'),
  vanguard8: line('base', 'The Vanguard is going down. It is over.'),
  vanguard9: line('base', 'Come home, all of you. The coffee is on.'),
};
export type StoryId = keyof typeof STORY;
