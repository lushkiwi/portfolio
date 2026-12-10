// ─────────────────────────────────────────────────────────────────────────────
// Everything the console shows comes from this file. Edit it and the apps update.
// Filled in from the November 2026 résumé and the "About me" page on
// lolpredictor.pro. Anything marked GUESS was inferred and is worth a look.
// ─────────────────────────────────────────────────────────────────────────────

export const profile = {
  name: 'Shikhar Joshi',
  initials: 'SJ',
  title: 'Math at UT Austin · ML/AI intern at Applied Materials',
  location: 'Austin, TX',
  photo: '/me.jpg', // optional: a square headshot in /public; also the About Me icon
  tagline: 'I study math and build AI tools, web apps and the occasional prediction model.',
  bio: [
    "Hey, I'm Shikhar. I study math at the University of Texas at Austin, with minors in business and computer science, and graduate in spring 2028.",
    "I'm an ML/AI software developer intern at Applied Materials, where I build AI tools for engineers. I also build web apps with Longhorn Developers at UT, and side projects like Draft Predictor, which you can run right here on this console.",
  ],
  // The short list shown as chips on the About screen.
  skills: ['Python', 'C++', 'TypeScript', 'Java', 'PyTorch', 'React', 'Next.js', 'Supabase', 'Local LLMs & RAG', 'SQL'],
  // The full list shown in the Résumé app.
  skillGroups: [
    { label: 'Languages', items: ['Java', 'Python', 'C', 'C++', 'C#', 'R', 'JavaScript', 'Go', 'Swift', 'SQL'] },
    {
      label: 'Frameworks & tools',
      items: ['Claude Code / Codex / Gemini', 'REST APIs', 'PyTorch', 'React', 'Next.js', 'Supabase', 'TensorFlow', 'Keras', 'Unity', 'Xcode'],
    },
    {
      label: 'Coursework',
      items: ['Data Structures', 'Calculus', 'Linear Algebra', 'Probability & Statistics', 'Discrete Math'],
    },
  ],
  interests: ['League of Legends', 'Esports analytics', 'Prediction markets', 'Game dev'], // GUESS, from your repos
};

// In résumé order.
export const work = [
  {
    company: 'Applied Materials',
    role: 'ML/AI Software Developer Intern',
    period: 'Jun 2026 – Dec 2026',
    location: 'Austin, TX',
    summary: 'AI and testing tools for the engineers who work on computational fluid dynamics (CFD) software.',
    stack: ['Python', 'C++', 'Local LLMs', 'RAG', 'FastAPI', 'ChromaDB', 'pytest', 'Linux'],
    highlights: [
      'Built a fully local RAG system (FastAPI, ChromaDB, Gemma) over 70k+ chunks of OpenFOAM docs and C++ source, so developers get answers backed by quotable evidence. It will be adapted to in-house CFD software.',
      'Built Python/pytest regression harnesses for CFD and geometric meshing software, growing coverage from 1 to 60+ tests, with a Tkinter GUI and visual reports showing where physics and chemistry variables deviate between versions.',
      'Found 90+ issues between versions (3% to 190% deviations), replaced an hours-long manual process, and wrote a skill so any engineer can create a test with agentic tools.',
    ],
  },
  {
    company: 'NPKi',
    role: 'Software Engineering Intern',
    period: 'Dec 2025 – Jun 2026',
    location: 'Houston, TX',
    summary: 'Automation for accounts payable and expense workflows on Infor LN ERP and Azure.',
    stack: ['Python', 'LangChain', 'Azure', 'LLM APIs', 'REST APIs', 'Infor LN ERP'],
    highlights: [
      'Built Python data pipelines and REST API integrations that retrieve and process hierarchical accounts payable data from Infor LN, using LangChain to classify expenses.',
      'Built expense fraud detection with Microsoft Fabric notebooks and Isolation Forest anomaly detection.',
      'Put LLM-driven automation into manager workflows for expense categorisation, priority-based approval routing and GL code assignment, saving 5+ hours of manual data entry a week.',
    ],
  },
  {
    company: 'UT Austin Longhorn Developers',
    role: 'Software Developer, UT Marketplace',
    period: 'Aug 2025 – Present',
    location: 'Austin, TX',
    summary: 'A full-stack marketplace web app for the UT Austin community.',
    stack: ['Next.js', 'TypeScript', 'React', 'Supabase', 'Tailwind CSS', 'Web Crypto API'],
    highlights: [
      'Engineered core features of UT Marketplace with TypeScript, Next.js, React, Supabase (PostgreSQL) and Tailwind CSS.',
      'Implemented end-to-end encrypted messaging with the Web Crypto API: RSA-OAEP (2048-bit) key exchange and AES-256-GCM, with PBKDF2 key derivation protecting private keys.',
      'Worked with developers, UX designers and product designers on projects reaching 100k lifetime users.',
    ],
  },
];

// Each project becomes its own app on the home screen.
// icon: a key of ICONS in src/os/ui.js.
// embed: a URL to run live on the touch screen, in the console's browser;
// these also show `stats` on the upper screen.
// app: the id of an app on this console that the project runs as (Clamshell).
export const projects = [
  {
    id: 'predictor',
    name: 'Draft Predictor',
    short: 'Draft Predictor',
    tagline: 'Predicts the next pick or ban in a pro League of Legends draft.',
    description: [
      'Given a professional League of Legends draft in progress, it gives a ranked probability for the next pick or ban, a win probability for each side, and the main reasons behind both.',
      'The next-action model is a LightGBM ranker trained with a listwise softmax objective on pro match data, with features built strictly as of each game so nothing leaks from the future. On 651 held-out games it puts the real pick in its top five 67% of the time, against 40% for the baseline.',
      'It is live at lolpredictor.pro, served by FastAPI on Railway.',
    ],
    stats: [
      { value: '28%', label: 'top-1 (baseline 12%)' },
      { value: '67%', label: 'top-5 (baseline 40%)' },
      { value: '83%', label: 'top-10 (baseline 58%)' },
    ],
    stack: ['Python', 'LightGBM', 'SHAP', 'FastAPI', 'Docker', 'Railway'],
    links: [
      { label: 'lolpredictor.pro', url: 'https://lolpredictor.pro/predictor/' },
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/lol-predicter' },
    ],
    embed: 'https://lolpredictor.pro/predictor/',
    color: '#c89b3c',
    icon: 'draft',
  },
  {
    id: 'draftdle',
    name: 'Draftdle',
    short: 'Draftdle',
    tagline: 'Guess the next champion in a real pro League of Legends draft.',
    description: [
      'A daily guessing game. A real draft from the LCK, LPL, LEC, LCS, Worlds, MSI or First Stand is paused before one pick or ban, and you have seven guesses to name the champion.',
      'Each wrong guess unlocks a hint: the event, the patch and series score, the Fearless state, the rosters, the role, and the champion\'s class and how often it was drafted on that patch. There is one puzzle a day, and an infinite mode with league and year filters.',
      'The data comes from 5,259 pro games since 2024. A standard-library Python pipeline syncs drafts from GRID\'s esports API, fills older patches and positions from Oracle\'s Elixir, and builds static files for a Vite, React and TypeScript site.',
    ],
    stats: [
      { value: '5,259', label: 'pro games (since 2024)' },
      { value: '7', label: 'leagues (and events)' },
      { value: '7', label: 'guesses (hints as you go)' },
    ],
    stack: ['TypeScript', 'React', 'Vite', 'Python', 'GRID API', 'Railway'],
    links: [
      { label: 'Play on lolpredictor.pro', url: 'https://lolpredictor.pro/draftdle/' },
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/draftdle' },
    ],
    embed: 'https://lolpredictor.pro/draftdle/',
    color: '#0aa5a0',
    icon: 'tiles',
  },
  {
    id: 'clamshell',
    name: 'Clamshell',
    short: 'Clamshell',
    tagline: 'A 3DS emulator compiled to WebAssembly. It runs the 3DS Player on this console.',
    description: [
      'Clamshell runs 3DS games in a web page. You bring your own game: it is read from your disk as it plays and never uploaded, and saves stay in the browser. It is what runs the 3DS Player app on this console.',
      'The engine is the Azahar emulator compiled to WebAssembly with Emscripten. The emulator runs in a web worker, draws with WebGL2 to an OffscreenCanvas, and uses threads on SharedArrayBuffer, which is why the page has to be cross-origin isolated. Homebrew like Craftus Reloaded runs at a full 60 fps, at 1 to 3 ms of emulator time per frame.',
      'Before settling on Azahar I also built and benchmarked Panda3DS, which has an ARM-to-WebAssembly JIT. It plays on a 3D model of the console, with keyboard, gamepad and touch input, three save-state slots per game, and saves you can download as a ZIP.',
    ],
    stack: ['C++', 'WebAssembly', 'Emscripten', 'WebGL2', 'Web Workers', 'three.js'],
    app: 'n3ds',
    links: [{ label: 'Source on GitHub', url: 'https://github.com/lushkiwi/web-3ds' }],
    color: '#d94862',
    icon: 'shell',
  },
  {
    id: 'ut-marketplace',
    name: 'UT Marketplace',
    short: 'Marketplace',
    tagline: 'A marketplace for the UT Austin community, with end-to-end encrypted messaging.',
    description: [
      'A full-stack marketplace web app where UT Austin students buy and sell, built with Longhorn Developers.',
      'I worked on core features and built the end-to-end encrypted messaging: RSA-OAEP (2048-bit) for key exchange and AES-256-GCM for messages, with PBKDF2 key derivation protecting each private key, all on the Web Crypto API.',
    ],
    stack: ['Next.js', 'TypeScript', 'React', 'Supabase', 'Tailwind CSS', 'Web Crypto API'],
    links: [
      { label: 'Live site', url: 'https://utmarketplace.vercel.app' },
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/UT-Marketplace' },
    ],
    color: '#bf5700',
    icon: 'cart',
  },
  {
    id: 'vision-agent',
    name: 'Vision Game Agent',
    short: 'Vision Agent',
    tagline: 'A vision model plays Pokémon FireRed from screen pixels alone.',
    description: [
      'An agent that plays Pokémon FireRed the way a person would: it captures the emulator window, has a vision-language model (Gemma, on this Mac or through Ollama) read the frame, and presses GBA buttons through the operating system. It gets no game memory, only pixels.',
      'A planner sets goals and an actor picks each move, with a text scratchpad for memory and a grid drawn over the frame so the model can name tiles. Most of the work went into keeping the model honest: it would invent menus and dialogue that were not on screen, so the harness checks the frame itself (frame differences, a dialogue-box detector, a map it builds from where the player has walked) and tells the model what is really there.',
      'Its first overnight run took 3,260 steps over 8 hours with no crashes and left the house into Pallet Town at step 1,555. It also defines a scored benchmark ("how far can your model get?") with tiers for how much help the model gets, and 416 tests that run without an emulator or model.',
    ],
    stack: ['Python', 'Gemma VLM', 'mGBA', 'Quartz', 'pytest'],
    links: [{ label: 'Source on GitHub', url: 'https://github.com/lushkiwi/vision-game-agent' }],
    color: '#e0a100',
    icon: 'eye',
  },
  {
    id: 'quantdesk',
    name: 'quantdesk',
    short: 'quantdesk',
    tagline: 'A swing-trading research desk where AI judges and Python holds the limits.',
    description: [
      'A paper-trading desk on Alpaca. Every weekday after the close, Python screens 120 US stocks and ETFs with six published strategies, each walk-forward tested on about ten years of daily bars with an embargo, fees, slippage and a deflated Sharpe ratio that discounts for the parameters tried.',
      'For each candidate, Gemini writes the case for the trade, Claude Sonnet argues against it, and Claude Opus decides: go, go smaller, or no. The models never write a price, a quantity or an order. Python sizes the trade and enforces hard limits (a daily loss limit, quarter Kelly, at most 1% of equity lost at the stop, and more), and it can only block or shrink a trade.',
      'Every candidate also gets the same trade with fixed levels and no AI, kept in a shadow book, so the scorecard shows whether the models add anything. It started in late November 2026, so there are not enough closed trades to judge yet.',
    ],
    stack: ['Python', 'pandas', 'Alpaca API', 'Gemini', 'Claude', 'pytest'],
    links: [{ label: 'Source on GitHub', url: 'https://github.com/lushkiwi/quantdesk' }],
    color: '#2f5bd3',
    icon: 'candles',
  },
  {
    id: 'prediction-markets',
    name: 'Prediction Market Bots',
    short: 'Market Bots',
    tagline: 'Kalshi bots that hunted for an edge in weather and crypto. Neither found one.',
    description: [
      'Two bots for Kalshi, the prediction market. Neither has ever traded real money: both trade in simulation against live prices, to find out whether a strategy has an edge before any money is at risk.',
      'The weather bot turns ensemble forecasts from Open-Meteo and the National Weather Service into probabilities for each market and records a fee-aware trade when its edge clears a threshold. It runs on Railway every 10 minutes, with results in Supabase Postgres. Its simulated results are negative so far, so it became a tool for finding where the forecast model is wrong.',
      'The crypto bot shadow-traded the 15-minute "price up?" markets for BTC, ETH, SOL and XRP. A 70-day study first found the market well calibrated, with no mispricing big enough to pay a taker\'s fees. The live test agreed: 2,579 simulated fills and $11,592 staked lost $517.42, and every model-driven strategy lost money while two simple controls that just backed the favourite came out slightly ahead.',
    ],
    stack: ['Python', 'Kalshi API', 'Open-Meteo', 'NWS', 'WebSockets', 'Supabase', 'pytest'],
    links: [
      { label: 'Weather bot on GitHub', url: 'https://github.com/lushkiwi/weather-bot' },
      { label: 'Crypto bot on GitHub', url: 'https://github.com/lushkiwi/kalshi-shadow-bot' },
    ],
    color: '#0ea5e9',
    icon: 'odds',
  },
  {
    id: 'digital-twin',
    name: 'Agentic Digital Twin',
    short: 'Digital Twin',
    tagline: 'An AI layer that finds and fixes faults in a simulated industrial system.',
    description: [
      'An agentic layer on top of Eclipse Ditto that turns a passive digital twin into an active problem solver. The twin is a chained motor, pump, valve and tank with coupled physics, so a motor bearing fault sags rpm, starves the line and drains the tank.',
      'A read-only "sleeper" agent watches telemetry and traces anomalies to their root cause. An interactive agent takes commands like "tank level is falling, find the cause and fix it" and writes back through a validating executor, showing every tool call it makes.',
      'It works with any model: OpenRouter, Anthropic, OpenAI or a local Ollama endpoint.',
    ],
    stack: ['Python', 'FastAPI', 'Eclipse Ditto', 'React', 'LiteLLM', 'Docker'],
    links: [{ label: 'Source on GitHub', url: 'https://github.com/lushkiwi/digital-twin-agentic' }],
    color: '#10b981',
    icon: 'nodes',
  },
  {
    id: 'album-guesser',
    name: 'Album Guesser',
    short: 'Album Guesser',
    tagline: 'Name the album from a blurred cover. Each wrong guess shows more of it.',
    description: [
      'A music trivia game. You see a blurred album cover and guess the album: a quarter of the cover starts sharp, and each wrong guess reveals another quarter. After three misses, hints give the year, the genres, the artist and then the title as blanks.',
      'The catalog holds about 3,650 studio albums by 650+ artists, from 1955 to today, with filters for 17 genres, year range and three difficulty levels. About 750 albums are hand-scored for how well known they are; the rest come from Deezer\'s public API, scored by fan count against those, with release years checked against iTunes.',
      'The next album is picked with weight popularity^k, so the default mode favours albums people recognise. It is a static Vite and React site with no backend.',
    ],
    stats: [
      { value: '3,650', label: 'albums (1955–now)' },
      { value: '650+', label: 'artists' },
      { value: '17', label: 'genres' },
    ],
    stack: ['React', 'Vite', 'Node', 'Deezer API', 'iTunes'],
    links: [
      { label: 'Play at album-guesser.vercel.app', url: 'https://album-guesser.vercel.app' },
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/album-guesser' },
    ],
    embed: 'https://album-guesser.vercel.app/',
    color: '#16a34a',
    icon: 'disc',
  },
  {
    id: 'mnist',
    name: 'MNIST from Scratch',
    short: 'MNIST',
    tagline: 'A handwritten-digit neural network in pure NumPy, no ML libraries.',
    description: [
      'A two-layer neural network (784 → 10 → 10) written from scratch in NumPy, with hand-coded forward and backward propagation, gradient descent and one-hot encoding.',
      'Trained on 42,000 MNIST examples with shuffled train/dev splits, comparing sigmoid and softmax activations and tuning for speed. It reaches 90 to 93% accuracy.',
    ],
    stack: ['Python', 'NumPy', 'Pandas', 'Matplotlib'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/ML-MNIST-from-scratch' },
      {
        label: 'Medium article',
        url: 'https://medium.com/@shikharhjoshi/handwritten-mnist-digit-recognition-from-scratch-71084c6b8f91',
      },
    ],
    color: '#ec4899',
    icon: 'digit',
  },
];

export const education = [
  {
    school: 'The University of Texas at Austin',
    degree: 'B.S. Mathematics',
    period: 'Aug 2024 – Spring 2028',
    notes: 'Minors in Business and Computer Science',
  },
];

export const certifications = [
  {
    name: 'AMD ROCm Certified Associate',
    issuer: 'AMD AI DevDay',
    period: 'Oct 2026',
    notes: 'HIP GPU programming, CUDA-to-HIP porting with HIPIFY, profiling with rocprofv3, FP32 vs FP16/BF16 in PyTorch.',
  },
];

export const resume = {
  pdf: '/Shikhar-Joshi-Resume.pdf', // in /public
  summary:
    'Math student at UT Austin (spring 2028) with three software roles so far: local LLM and RAG tooling and regression testing for CFD software at Applied Materials, LLM-driven finance automation at NPKi, and full-stack work with end-to-end encryption on UT Marketplace.',
};

// icon: a key of SOCIAL in src/os/ui.js. The first two also sit in the home
// menu's applet bar.
export const contact = {
  email: 'shikharhjoshi@gmail.com',
  links: [
    { label: 'LinkedIn', handle: 'in/shikharj06', url: 'https://www.linkedin.com/in/shikharj06/', icon: 'linkedin' },
    { label: 'GitHub', handle: 'lushkiwi', url: 'https://github.com/lushkiwi', icon: 'github' },
    { label: 'Instagram', handle: '@sjoshi.06', url: 'https://www.instagram.com/sjoshi.06/', icon: 'instagram' },
    { label: 'TikTok', handle: '@shikhar_2006', url: 'https://www.tiktok.com/@shikhar_2006', icon: 'tiktok' },
    { label: 'X', handle: '@itskiwipog', url: 'https://x.com/itskiwipog', icon: 'x' },
  ],
};
