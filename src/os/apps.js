// The apps on the home menu. Each lives in its own module under ./apps/ and
// exports a mount({ top, bottom, ui, os, system, app }) that fills the two
// native-pixel screens (see kit.js for the contract). This file is only the
// registry: what the home menu shows for each app and which mount runs it.
import { projects, contact, profile } from '../content.js';
import { ICONS, esc } from './ui.js';
import { mount as mountAbout } from './apps/about.js';
import { mount as mountResume } from './apps/resume.js';
import { mount as mountWork } from './apps/work.js';
import { mountProject } from './apps/project.js';
import { mountPredictor } from './apps/predictor.js';
import { mount as mountContact } from './apps/contact.js';
import { mount as mountGame } from './apps/game.js';
import { mount as mountGba } from './apps/gba.js';
import { mount as mountNds } from './apps/nds.js';
import { mount as mountN3ds } from './apps/n3ds.js';
import { mount as mountSettings } from './apps/settings.js';

export function buildApps() {
  return [
    { id: 'about', title: 'About Me', short: 'About', subtitle: 'Who I am and what I care about', color: '#f25f4c', icon: profile.photo ? `<img src="${esc(profile.photo)}" alt="" />` : ICONS.user, mount: mountAbout },
    { id: 'resume', title: 'Résumé', subtitle: 'The one-page version', color: '#3b82f6', icon: ICONS.file, mount: mountResume },
    { id: 'work', title: 'Work History', short: 'Work', subtitle: "Where I've worked and what I did there", color: '#8b5cf6', icon: ICONS.briefcase, mount: mountWork },
    ...projects.map((p) => ({
      id: p.id,
      title: p.name,
      short: p.short || p.name,
      subtitle: p.tagline,
      color: p.color,
      icon: ICONS[p.icon] || ICONS.code,
      // a project with a live URL runs on the console; the rest are write-ups
      mount: p.embed ? mountPredictor(p) : mountProject(p),
    })),
    { id: 'contact', title: 'Contact & Socials', short: 'Contact', subtitle: ['Email', ...contact.links.map((l) => l.label)].join(' · '), color: '#14b8a6', icon: ICONS.mail, mount: mountContact },
    { id: 'game', title: 'Paper Pilot', short: 'Paper Pilot', subtitle: 'A quick game. Thread the plane through the gates.', color: '#6366f1', icon: ICONS.plane, mount: mountGame },
    { id: 'gba', title: 'GBA Player', short: 'GBA', subtitle: 'Play your own Game Boy Advance games, right on this device', color: '#5146b8', icon: ICONS.gba, mount: mountGba },
    { id: 'nds', title: 'DS Player', short: 'DS', subtitle: 'Play your own Nintendo DS games, both screens and touch, right on this device', color: '#2d6f9e', icon: ICONS.nds, mount: mountNds },
    { id: 'n3ds', title: '3DS Player', short: '3DS', subtitle: 'Play your own 3DS games, both screens and touch, on a second 3DS', color: '#a3283a', icon: ICONS.n3ds, mount: mountN3ds },
    { id: 'settings', title: 'Settings', subtitle: 'Shell colour, screen and power', color: '#64748b', icon: ICONS.gear, mount: mountSettings },
  ];
}

// Folders on the home menu, as on the handheld. Each takes the place of its
// first app; the rest of the home menu keeps its order.
export const FOLDERS = [
  { id: 'projects', title: 'Projects', noun: 'projects', apps: projects.map((p) => p.id) },
  { id: 'games', title: 'Games', noun: 'games and players', apps: ['game', 'gba', 'nds', 'n3ds'] },
];
