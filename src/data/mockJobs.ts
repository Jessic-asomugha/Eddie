import { JobApplication, SecondLookJob } from '../types/eddie';

export const INITIAL_APPLICATIONS: JobApplication[] = [
  {
    id: 'app-1',
    roleTitle: 'Junior Frontend & AI Product Engineer',
    company: 'VerveFlow Studio',
    location: 'Remote',
    source: 'FlexJobs',
    compensation: '$42k – $52k / yr',
    foundAt: 'Today, 09:15',
    status: 'ready_for_review',
    fitLevel: 'Strong fit',
    fitReason:
      'Matches your React + TypeScript foundation and directly values your BriefDesk structured LLM extraction work.',
    jobSummary:
      'Small product studio building calm workflow tools for remote operations teams. Looking for a junior engineer comfortable in React, TypeScript, and wiring structured AI responses into clean UI states.',
    emphasizedFromProfile: [
      'Moved BriefDesk (structured JSON extraction) ahead of general web projects',
      'Highlighted KoraPay Labs form clarity & 18% drop-off reduction',
      'Ordered TypeScript, React, and Structured LLM Outputs first in skills',
    ],
    tailoredCv: {
      summary:
        'Junior frontend and AI product developer experienced in React, TypeScript, and structured LLM output workflows. Focused on turning raw text and multi-step inputs into clear, reliable user interfaces.',
      skillsOrder: [
        'React',
        'TypeScript',
        'Structured LLM Outputs',
        'Prompt Evaluation',
        'Tailwind CSS',
        'Node.js',
        'REST APIs',
        'PostgreSQL',
        'Git',
      ],
      sections: [
        {
          heading: 'Selected AI & Frontend Projects',
          items: [
            {
              title: 'BriefDesk — Meeting-Note Summarizer',
              subtitle: 'React, TypeScript, Node.js, Structured Outputs',
              bullets: [
                'Built a structured JSON extraction pipeline that turns raw meeting transcripts into clear owners and next steps.',
                'Designed a calm, low-clutter review interface focused on fast scanning and manual correction.',
              ],
            },
            {
              title: 'PaySplit UI — Accessible Group Receipt Splitter',
              subtitle: 'React, TypeScript, Tailwind CSS',
              bullets: [
                'Engineered full keyboard navigation and predictable state transitions across multi-person receipt flows.',
              ],
            },
          ],
        },
        {
          heading: 'Work Experience',
          items: [
            {
              title: 'Junior Frontend Developer — KoraPay Labs',
              subtitle: 'Jun 2024 – Present',
              bullets: [
                'Built responsive onboarding and payout verification flows in React and TypeScript.',
                'Simplified multi-step verification forms with product design, reducing form drop-off by 18%.',
                'Integrated REST endpoints and clear webhook status states so users see live progress without refreshing.',
              ],
            },
            {
              title: 'Freelance Web Developer — Independent Client Projects',
              subtitle: 'Oct 2023 – May 2024',
              bullets: [
                'Delivered four client booking and landing web apps using React, Tailwind CSS, Node.js, and PostgreSQL.',
              ],
            },
          ],
        },
        {
          heading: 'Education',
          items: [
            {
              title: 'B.Sc. Computer Science — University of Lagos',
              subtitle: '2019 – 2023 · Second Class Upper',
              bullets: [
                'ALX Software Engineering Foundations graduate (2023) covering TypeScript, Node.js, and relational data.',
              ],
            },
          ],
        },
      ],
    },
    coverLetter: `Hi VerveFlow team,

I'm applying for the Junior Frontend & AI Product Engineer role. Reading your note about building calm workflow tools rather than noisy dashboards immediately felt familiar.

At KoraPay Labs, I spend most of my week in React and TypeScript simplifying multi-step onboarding and verification flows—work that helped cut form drop-off by 18% when we stripped out unnecessary clutter and made webhook states clear. Outside of work, I built BriefDesk, a small tool that uses structured JSON extraction to turn messy call notes into clean action lists people can verify in seconds.

I'm currently deepening my skills in LLM evaluation harnesses and streaming React UI patterns, and I'd love to bring steady frontend craft and a practical, grounded approach to AI features to your team.

Best,
Tunde Adebayo
https://tundeadebayo.dev · https://github.com/tunde-adebayo`,
  },
  {
    id: 'app-2',
    roleTitle: 'React & TypeScript Developer (Entry-Level)',
    company: 'Paystacker Africa',
    location: 'Lagos Hybrid',
    source: 'Jobberman',
    compensation: '₦650k – ₦850k / mo',
    foundAt: 'Today, 08:40',
    status: 'ready_for_review',
    fitLevel: 'Strong fit',
    fitReason:
      'Directly aligns with your fintech onboarding experience at KoraPay Labs and Lagos hybrid availability.',
    jobSummary:
      'Growing Lagos fintech team hiring an entry-level React and TypeScript engineer to improve merchant checkout and settlement dashboards.',
    emphasizedFromProfile: [
      'Led with KoraPay Labs merchant onboarding & payout verification experience',
      'Reordered PaySplit UI and CampusTransit to show payment UI & low-bandwidth reliability',
      'Included your personal lens on calm banking interfaces',
    ],
    tailoredCv: {
      summary:
        'Frontend developer based in Lagos with production fintech experience building React and TypeScript merchant onboarding, verification, and payment flows tailored for real-world mobile networks.',
      skillsOrder: [
        'React',
        'TypeScript',
        'REST APIs',
        'Tailwind CSS',
        'JavaScript (ES2022)',
        'Node.js',
        'PostgreSQL',
        'Git',
      ],
      sections: [
        {
          heading: 'Work Experience',
          items: [
            {
              title: 'Junior Frontend Developer — KoraPay Labs',
              subtitle: 'Jun 2024 – Present',
              bullets: [
                'Built merchant onboarding and payout verification flows in React and TypeScript.',
                'Reduced multi-step form drop-off by 18% by partnering with design on clearer step structure and error copy.',
                'Wired REST APIs and webhook verification states so merchants see live payout checks reliably.',
              ],
            },
            {
              title: 'Freelance Web Developer — Independent Client Projects',
              subtitle: 'Oct 2023 – May 2024',
              bullets: [
                'Shipped four small-business web apps in React, Tailwind CSS, and Node.js with PostgreSQL intake flows.',
                'Tested mobile load performance and keyboard accessibility across slower connections.',
              ],
            },
          ],
        },
        {
          heading: 'Relevant Projects',
          items: [
            {
              title: 'PaySplit UI — Accessible Group Receipt Splitter',
              subtitle: 'React, TypeScript, Tailwind CSS',
              bullets: [
                'Created a keyboard-accessible React and TypeScript interface for splitting group receipts cleanly.',
              ],
            },
            {
              title: 'CampusTransit — Resilient Shuttle Schedule App',
              subtitle: 'TypeScript, Local Caching',
              bullets: [
                'Built a cached JSON timetable app used by roughly 400 students on spotty mobile data during exams.',
              ],
            },
          ],
        },
        {
          heading: 'Education',
          items: [
            {
              title: 'B.Sc. Computer Science — University of Lagos',
              subtitle: '2019 – 2023 · ALX Software Engineering Foundations (2023)',
              bullets: [],
            },
          ],
        },
      ],
    },
    coverLetter: `Hello Paystacker Africa hiring team,

I'm writing to apply for the Entry-Level React & TypeScript Developer role in Lagos. Having built merchant onboarding and payout verification interfaces at KoraPay Labs, I know how much trust depends on small details—honest error messages, predictable loading states, and forms that don't stall on mobile data.

In my current role, working closely with product design to simplify our verification steps lowered form drop-off by 18%. Earlier, during finals week at UNILAG, I built CampusTransit with resilient local caching so students on slow connections could still check shuttle schedules reliably.

I enjoy working in collaborative teams with thoughtful code reviews, and I'd be glad to contribute to your merchant checkout experience.

Warm regards,
Tunde Adebayo
https://github.com/tunde-adebayo`,
  },
  {
    id: 'app-3',
    roleTitle: 'Associate Web Engineer — AI Tooling',
    company: 'Northstar Docs',
    location: 'Remote',
    source: 'Indeed',
    compensation: '$45k – $55k / yr',
    foundAt: 'Yesterday, 17:20',
    status: 'ready_for_review',
    fitLevel: 'Strong fit',
    fitReason:
      'Matches your interest in practical AI documentation tools, TypeScript, Node.js, and clear technical writing.',
    jobSummary:
      'Developer-docs platform seeking an associate web engineer to build structured doc-summarization helpers and interactive React web views.',
    emphasizedFromProfile: [
      'Featured BriefDesk structured extraction + Prompt Evaluation & Python skills',
      'Highlighted technical writing notes on DEV alongside Node.js & Express API work',
    ],
    tailoredCv: {
      summary:
        'Associate web and AI engineer combining React and TypeScript UI work with Node.js backends and structured LLM extraction.',
      skillsOrder: [
        'TypeScript',
        'React',
        'Node.js',
        'Express',
        'Structured LLM Outputs',
        'Prompt Evaluation',
        'Python',
        'REST APIs',
        'Tailwind CSS',
      ],
      sections: [
        {
          heading: 'AI & Web Projects',
          items: [
            {
              title: 'BriefDesk — Structured Transcript & Note Summarizer',
              subtitle: 'React, TypeScript, Node.js',
              bullets: [
                'Implemented structured JSON output parsing to extract action items and owners reliably from unstructured text.',
              ],
            },
            {
              title: 'Technical Writing — DEV Community',
              subtitle: 'dev.to/tundeadebayo',
              bullets: [
                'Published clear, jargon-free notes on TypeScript patterns and practical frontend architecture.',
              ],
            },
          ],
        },
        {
          heading: 'Experience',
          items: [
            {
              title: 'Junior Frontend Developer — KoraPay Labs',
              subtitle: 'Jun 2024 – Present',
              bullets: [
                'Built React and TypeScript verification flows and integrated REST endpoints with live status feedback.',
                'Partnered with design to simplify multi-step forms, lowering drop-off by 18%.',
              ],
            },
            {
              title: 'Freelance Web Developer',
              subtitle: 'Oct 2023 – May 2024',
              bullets: [
                'Delivered four web applications using React, Node.js, Express, and PostgreSQL.',
              ],
            },
          ],
        },
      ],
    },
    coverLetter: `Hi Northstar Docs team,

I'm applying for the Associate Web Engineer (AI Tooling) position. I enjoy building tools that turn messy text into clear, verifiable interfaces—which is why your focus on structured documentation helpers stood out to me.

Recently I built BriefDesk, a React and Node.js app that extracts structured action lists from raw meeting notes, and I'm currently learning evaluation harnesses to keep LLM outputs dependable before they ever reach a user. At KoraPay Labs, my day-to-day work is in React, TypeScript, and REST APIs.

Thank you for considering my application.

Best,
Tunde Adebayo
https://tundeadebayo.dev`,
  },
  {
    id: 'app-4',
    roleTitle: 'Junior Full-Stack JavaScript Developer',
    company: 'Creekside Health',
    location: 'Remote',
    source: 'We Work Remotely',
    compensation: '$40k – $48k / yr',
    foundAt: 'Yesterday, 11:05',
    sentAt: 'Yesterday, 14:30',
    status: 'sent',
    fitLevel: 'Good fit',
    fitReason:
      'Fits your React, Node.js, Express, and PostgreSQL stack from ALX and freelance booking apps.',
    jobSummary:
      'Patient intake and clinic scheduling platform looking for a junior full-stack JavaScript developer comfortable with accessible forms and PostgreSQL.',
    emphasizedFromProfile: [
      'Foregrounded freelance booking & PostgreSQL intake builds alongside KoraPay form accessibility',
      'Ordered Node.js, Express, PostgreSQL, and React at the top',
    ],
    tailoredCv: {
      summary:
        'Full-stack JavaScript and TypeScript developer experienced in accessible React intake forms, Node.js/Express APIs, and PostgreSQL.',
      skillsOrder: [
        'JavaScript (ES2022)',
        'TypeScript',
        'React',
        'Node.js',
        'Express',
        'PostgreSQL',
        'REST APIs',
        'Tailwind CSS',
      ],
      sections: [
        {
          heading: 'Work Experience',
          items: [
            {
              title: 'Junior Frontend Developer — KoraPay Labs',
              subtitle: 'Jun 2024 – Present',
              bullets: [
                'Built accessible, multi-step onboarding forms in React and TypeScript, reducing user drop-off by 18%.',
                'Integrated backend REST endpoints and clear status checks.',
              ],
            },
            {
              title: 'Freelance Web Developer — Client Booking Apps',
              subtitle: 'Oct 2023 – May 2024',
              bullets: [
                'Built four small-business booking and intake web apps backed by Node.js and PostgreSQL.',
                'Audited keyboard navigation and mobile performance across low-bandwidth connections.',
              ],
            },
          ],
        },
        {
          heading: 'Education & Training',
          items: [
            {
              title: 'ALX Software Engineering Foundations & B.Sc. Computer Science (UNILAG)',
              subtitle: '2019 – 2023',
              bullets: [
                'Full-stack curriculum covering Node.js, REST APIs, and relational PostgreSQL schemas.',
              ],
            },
          ],
        },
      ],
    },
    coverLetter: `Hi Creekside Health team,

I'm excited to apply for the Junior Full-Stack JavaScript Developer role. Building patient intake and scheduling software calls for calm, forgiving forms—something I care deeply about.

Across my freelance work building booking apps with Node.js and PostgreSQL, and my current role at KoraPay Labs simplifying multi-step React forms, I've seen how small improvements in keyboard navigation and clear validation directly reduce drop-off.

I'd welcome the chance to contribute to Creekside Health's scheduling platform.

Best regards,
Tunde Adebayo`,
  },
  {
    id: 'app-5',
    roleTitle: 'Frontend Engineer — Design Systems & UI',
    company: 'Kestrel Cloud',
    location: 'Remote',
    source: 'Wellfound',
    compensation: '$44k – $54k / yr',
    foundAt: '2 days ago',
    status: 'ready_for_review',
    fitLevel: 'Good fit',
    fitReason:
      'Strong alignment with your PaySplit UI accessibility work, Tailwind CSS, and design collaboration at KoraPay Labs.',
    jobSummary:
      'Early-stage developer platform seeking a junior frontend engineer to maintain accessible React components and partner closely with product design.',
    emphasizedFromProfile: [
      'Led with PaySplit UI keyboard accessibility and design partnership at KoraPay Labs',
      'Shared your sister banking-app story as proof of user empathy',
    ],
    tailoredCv: {
      summary:
        'Frontend engineer specializing in clean React, TypeScript, and Tailwind CSS interfaces with a strong focus on keyboard accessibility and design collaboration.',
      skillsOrder: [
        'React',
        'TypeScript',
        'Tailwind CSS',
        'JavaScript (ES2022)',
        'REST APIs',
        'Git',
      ],
      sections: [
        {
          heading: 'UI & Component Experience',
          items: [
            {
              title: 'Junior Frontend Developer — KoraPay Labs',
              subtitle: 'Jun 2024 – Present',
              bullets: [
                'Collaborated closely with product design to refine multi-step React forms, lowering drop-off by 18%.',
                'Implemented clear status feedback and responsive layouts in React and TypeScript.',
              ],
            },
            {
              title: 'PaySplit UI — Accessible Component Project',
              subtitle: 'React, TypeScript, Tailwind CSS',
              bullets: [
                'Designed and built a zero-clutter receipt splitter with full keyboard navigation.',
              ],
            },
          ],
        },
        {
          heading: 'Additional Experience',
          items: [
            {
              title: 'Freelance Web Developer',
              subtitle: 'Oct 2023 – May 2024',
              bullets: [
                'Delivered four responsive client web apps with mobile performance and accessibility audits.',
              ],
            },
          ],
        },
      ],
    },
    coverLetter: `Hello Kestrel Cloud team,

I'm applying for the Frontend Engineer (Design Systems & UI) role. I got into UI engineering because I watched people close to me get stuck on cluttered software—and realized clean spacing, predictable keyboard behavior, and honest copy are real engineering work.

At KoraPay Labs, I partner closely with product design to build React and TypeScript flows that cut onboarding drop-off by 18%. On the side, I built PaySplit UI to practice accessible component states without relying on heavy component libraries.

I'd love to help keep Kestrel Cloud's interface crisp and approachable.

Best,
Tunde Adebayo
https://tundeadebayo.dev`,
  },
];

export const INITIAL_SECOND_LOOK_JOBS: SecondLookJob[] = [
  {
    id: 'sl-1',
    roleTitle: 'Frontend Developer (Short-Term Contract)',
    company: 'BrightPixel Agency',
    location: 'Remote',
    source: 'Indeed',
    compensation: '$28 – $35 / hr',
    foundAt: 'Today, 10:05',
    reason: 'Thin job description with unclear scope and no listed tech stack details.',
    jobSummary:
      'Digital agency looking for a fast frontend contractor to help with upcoming client microsites. Tech stack and team setup discussed during intro call.',
    applyUrl: 'https://indeed.com/viewjob?example=brightpixel',
  },
  {
    id: 'sl-2',
    roleTitle: 'IT Support & Junior Web Maintainer',
    company: 'MetroServe Logistics',
    location: 'Lagos On-site',
    source: 'Jobberman',
    compensation: '₦320k / mo',
    foundAt: 'Today, 07:50',
    reason: 'Slightly below your target engineering level; mostly CMS page updates and helpdesk.',
    jobSummary:
      'Maintain company brochure website, update WordPress plugins, and assist office staff with hardware and email troubleshooting.',
    applyUrl: 'https://jobberman.com/listings/example-metroserve',
  },
  {
    id: 'sl-3',
    roleTitle: 'Backend Python & ML Infrastructure Engineer',
    company: 'Helios Data',
    location: 'Remote',
    source: 'FlexJobs',
    compensation: '$65k – $80k / yr',
    foundAt: 'Yesterday, 16:10',
    reason: 'Heavy distributed Python & Kubernetes focus outside your frontend and product AI core.',
    jobSummary:
      'Build and scale GPU inference workers, Celery queues, and internal Python telemetry pipelines.',
    applyUrl: 'https://flexjobs.com/jobs/example-helios',
  },
  {
    id: 'sl-4',
    roleTitle: 'Junior Software Developer (On-Site)',
    company: 'Oakridge Finance',
    location: 'Abuja On-site',
    source: 'Jobberman',
    compensation: '₦550k / mo',
    foundAt: '2 days ago',
    reason: 'Requires full-time on-site presence in Abuja, outside your remote or Lagos hybrid preference.',
    jobSummary:
      'Join our Abuja office five days a week to build internal React dashboards and reporting tools.',
    applyUrl: 'https://jobberman.com/listings/example-oakridge',
  },
];
