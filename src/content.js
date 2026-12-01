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
// embed: a URL to run live on the touch screen (only Draft Predictor has one).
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
      { label: 'lolpredictor.pro', url: 'https://lolpredictor.pro' },
      { label: 'Source on GitHub', url: 'https://github.com/lushkiwi/lol-predicter' },
    ],
    embed: 'https://lolpredictor.pro',
    color: '#c89b3c',
    icon: 'draft',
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
    id: 'kalshi-weather-bot',
    name: 'Kalshi Weather Bot',
    short: 'Weather Bot',
    tagline: 'Turns weather forecasts into odds and trades Kalshi weather markets.',
    description: [
      'A systematic trading bot for Kalshi weather markets. It converts ensemble forecasts from Open-Meteo and the National Weather Service into probability distributions and compares them with the probabilities the market implies.',
      'It places a fee-aware trade only when the expected-value edge clears a set threshold. It runs in paper mode by default, and live trading needs several explicit confirmations.',
    ],
    stack: ['Python', 'Kalshi API', 'Open-Meteo', 'NWS', 'pytest'],
    links: [{ label: 'Source on GitHub', url: 'https://github.com/lushkiwi/kalshi-weather-bot' }],
    color: '#0ea5e9',
    icon: 'cloud',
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
