import { MasterProfile, WorkPreferences } from '../types/eddie';

export const INITIAL_MASTER_PROFILE: MasterProfile = {
  fullName: 'Tunde Adebayo',
  headline: 'Junior Web & AI Developer',
  location: 'Lagos, Nigeria · Open to Remote & Hybrid',
  email: 'tunde.adebayo.dev@example.com',
  avatarUrl: '/src/assets/images/avatar_sample_user_1796913487261.jpg',
  basics: {
    bio: 'I am a junior web and AI developer focused on building calm, fast web applications with React and TypeScript, and integrating practical LLM workflows like structured extraction and lightweight evaluation. I care about clear interfaces that ordinary people can navigate without friction.',
    education: [
      {
        id: 'edu-1',
        institution: 'University of Lagos',
        degree: 'B.Sc. Computer Science',
        period: '2019 – 2023',
        details: 'Graduated with Second Class Upper; final-year capstone built an offline-tolerant student transit schedule tool.',
      },
      {
        id: 'edu-2',
        institution: 'ALX Software Engineering Foundations',
        degree: 'Certificate in Full-Stack Web Engineering',
        period: '2023',
        details: 'Completed 12-month project-based curriculum covering TypeScript, Node.js, REST APIs, and relational databases.',
      },
    ],
    workExperience: [
      {
        id: 'exp-1',
        role: 'Junior Frontend Developer',
        company: 'KoraPay Labs',
        period: 'Jun 2024 – Present',
        highlights: [
          'Built responsive merchant onboarding and payout verification flows in React and TypeScript.',
          'Partnered with product design to simplify multi-step verification forms, reducing form drop-off by 18%.',
          'Integrated REST API endpoints and clear webhook status states so merchants see payment checks without refreshing.',
        ],
      },
      {
        id: 'exp-2',
        role: 'Freelance Web Developer',
        company: 'Independent Client Projects',
        period: 'Oct 2023 – May 2024',
        highlights: [
          'Built four small-business booking and product landing sites using React, Tailwind CSS, and Node.js.',
          'Added lightweight contact, booking, and structured intake workflows backed by PostgreSQL.',
          'Audited keyboard navigation and mobile load performance across low-bandwidth connections.',
        ],
      },
    ],
    skills: [
      'React',
      'TypeScript',
      'Tailwind CSS',
      'JavaScript (ES2022)',
      'Node.js',
      'Express',
      'REST APIs',
      'Python',
      'Structured LLM Outputs',
      'Prompt Evaluation',
      'PostgreSQL',
      'Git',
    ],
  },
  onlinePresence: {
    github: 'https://github.com/tunde-adebayo',
    portfolio: 'https://tundeadebayo.dev',
    otherLinks: [
      {
        id: 'link-1',
        label: 'LinkedIn',
        url: 'https://linkedin.com/in/tunde-adebayo',
      },
      {
        id: 'link-2',
        label: 'Technical Notes (DEV)',
        url: 'https://dev.to/tundeadebayo',
      },
    ],
    projects: [
      {
        id: 'proj-1',
        name: 'BriefDesk',
        summary:
          'Minimalist meeting-note summarizer using React, Node.js, and structured JSON extraction to turn messy call notes into owners and next steps.',
        url: 'https://github.com/tunde-adebayo/briefdesk',
        stack: 'React, TypeScript, Node.js, Structured Outputs',
      },
      {
        id: 'proj-2',
        name: 'PaySplit UI',
        summary:
          'Keyboard-accessible React and TypeScript group receipt splitter designed for zero-clutter mobile and desktop use.',
        url: 'https://github.com/tunde-adebayo/paysplit-ui',
        stack: 'React, TypeScript, Tailwind CSS',
      },
      {
        id: 'proj-3',
        name: 'CampusTransit',
        summary:
          'Live campus shuttle schedule app built with TypeScript and resilient local caching so students could check morning buses even on spotty data.',
        url: 'https://github.com/tunde-adebayo/campustransit',
        stack: 'TypeScript, REST APIs, Local Storage Cache',
      },
    ],
  },
  direction: {
    learning:
      'Evaluation harnesses for LLM outputs, streaming UI patterns in React, and accessible component design without heavy third-party UI kits.',
    aspirations:
      'Grow into a product-minded frontend and AI engineer who bridges thoughtful, reliable interfaces with grounded AI features that save people real time.',
  },
  personal: {
    stories: [
      {
        id: 'story-1',
        title: 'Fixing the campus shuttle tracker during exam week',
        story:
          'During finals week at UNILAG, the student bus timetable page kept timing out on mobile networks. On a Sunday night I rebuilt the feed into a tiny cached JSON view with CampusTransit so roughly 400 students stopped missing early morning shuttles.',
      },
      {
        id: 'story-2',
        title: 'Why I care about calm interfaces',
        story:
          'Watching my younger sister get stuck on cluttered mobile banking screens taught me that clear spacing, honest error messages, and sensible defaults are engineering work, not just polish.',
      },
    ],
    writingVoice:
      'Direct, warm, and unhurried. I skip buzzwords like "synergy" or "rockstar", point to what I actually built, and keep sentences clear enough to read aloud.',
  },
};

export const INITIAL_WORK_PREFERENCES: WorkPreferences = {
  rolesWanted: [
    'Junior Frontend Developer',
    'Junior AI Product Engineer',
    'Associate Full-Stack JavaScript Developer',
    'React & TypeScript Engineer',
  ],
  rolesAvoided: [
    'Senior / Staff Architect',
    'Pure ML PhD Research',
    'WordPress Theme Maintenance',
    'Unpaid Internships',
  ],
  into: [
    'Product-led engineering teams',
    'Remote or Lagos hybrid setups',
    'Active mentorship and code reviews',
    'Practical AI workflows with real users',
    'Clean, accessible UI craft',
  ],
  notInto: [
    '24/7 on-call rotations',
    'Crypto / Web3 hype projects',
    'Micro-managed screenshot tracking',
    'Legacy jQuery rewrites',
  ],
  preferredSources: ['Indeed', 'Jobberman', 'FlexJobs', 'Wellfound', 'We Work Remotely'],
  applicationLimit: {
    count: 5,
    period: 'day',
  },
  searchLimit: {
    count: 10,
    period: 'hour',
  },
  reviewBeforeSend: true,
};

export const AVAILABLE_JOB_SOURCES = [
  'Indeed',
  'Jobberman',
  'FlexJobs',
  'Wellfound',
  'We Work Remotely',
  'LinkedIn Jobs',
  'Otta',
];
