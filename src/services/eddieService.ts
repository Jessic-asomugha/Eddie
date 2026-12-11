import {
  CvParseDiff,
  JobApplication,
  MasterProfile,
  ProfileThemeId,
  SecondLookJob,
  WorkPreferences,
} from '../types/eddie';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Placeholder function: Replace with real PDF text extraction + AI structuring endpoint later.
 */
export async function parseUploadedCv(
  fileName: string,
  currentProfile: MasterProfile
): Promise<CvParseDiff> {
  await sleep(1250);

  const cleanFileName = fileName || 'Tunde_Adebayo_CV_2025.pdf';

  const proposedProfile: MasterProfile = {
    ...currentProfile,
    basics: {
      ...currentProfile.basics,
      bio: currentProfile.basics.bio.includes('KoraPay')
        ? currentProfile.basics.bio
        : `${currentProfile.basics.bio.trim()} Previously shipped merchant onboarding flows at KoraPay Labs.`,
      skills: Array.from(
        new Set([
          ...currentProfile.basics.skills,
          'Accessible Forms',
          'JSON Schema Validation',
        ])
      ),
    },
    onlinePresence: {
      ...currentProfile.onlinePresence,
      otherLinks: currentProfile.onlinePresence.otherLinks.some((l) =>
        l.label.toLowerCase().includes('resume')
      )
        ? currentProfile.onlinePresence.otherLinks
        : [
            ...currentProfile.onlinePresence.otherLinks,
            {
              id: `link-${Date.now()}`,
              label: 'Archived PDF Source',
              url: `local-file://${cleanFileName}`,
            },
          ],
    },
    direction: {
      ...currentProfile.direction,
      learning: currentProfile.direction.learning.includes('Playwright')
        ? currentProfile.direction.learning
        : `${currentProfile.direction.learning.replace(/\.$/, '')}, plus lightweight Playwright end-to-end checks.`,
    },
  };

  return {
    fileName: cleanFileName,
    detectedItemsCount: 9,
    notes: [
      `Sorted work history (${proposedProfile.basics.workExperience.length} roles) and education (${proposedProfile.basics.education.length} entries) into Basics.`,
      `Detected ${proposedProfile.basics.skills.length} technical skills and added "Accessible Forms" and "JSON Schema Validation" found in your project notes.`,
      `Matched GitHub, portfolio URL, and ${proposedProfile.onlinePresence.projects.length} project summaries into Online Presence & Proof.`,
      `Kept your existing personal stories and natural writing voice untouched in You.`,
    ],
    proposedProfile,
  };
}

/**
 * Builds a tailored CV and cover letter strictly from the user's MasterProfile
 * without inventing any facts, roles, or metrics.
 */
export function buildTailoredMaterialsFromProfile(
  roleTitle: string,
  company: string,
  jobSummary: string,
  profile: MasterProfile
): Pick<JobApplication, 'tailoredCv' | 'coverLetter' | 'emphasizedFromProfile'> {
  const topProjects = profile.onlinePresence.projects.slice(0, 2);
  const topExperience = profile.basics.workExperience.slice(0, 2);
  const topEducation = profile.basics.education[0];
  const prioritizedSkills = profile.basics.skills.slice(0, 9);

  const firstExp = topExperience[0];
  const firstProj = topProjects[0];

  const tailoredCv = {
    summary: `${profile.headline} applying for ${roleTitle} at ${company}. ${profile.basics.bio.split('. ')[0]}.`,
    skillsOrder: prioritizedSkills,
    sections: [
      {
        heading: 'Relevant Work Experience',
        items: topExperience.map((exp) => ({
          title: `${exp.role} — ${exp.company}`,
          subtitle: exp.period,
          bullets: exp.highlights,
        })),
      },
      {
        heading: 'Selected Projects',
        items: topProjects.map((proj) => ({
          title: proj.name,
          subtitle: proj.stack,
          bullets: [proj.summary],
        })),
      },
      ...(topEducation
        ? [
            {
              heading: 'Education',
              items: [
                {
                  title: `${topEducation.degree} — ${topEducation.institution}`,
                  subtitle: topEducation.period,
                  bullets: [topEducation.details],
                },
              ],
            },
          ]
        : []),
    ],
  };

  const coverLetter = `Hi ${company} team,

I'm applying for the ${roleTitle} role. ${jobSummary.split('.')[0]}.

${
  firstExp
    ? `Most recently as ${firstExp.role} at ${firstExp.company} (${firstExp.period}), ${firstExp.highlights[0]?.charAt(0).toLowerCase()}${firstExp.highlights[0]?.slice(1)}`
    : profile.basics.bio
}

${
  firstProj
    ? `I also built ${firstProj.name} (${firstProj.stack}) — ${firstProj.summary.charAt(0).toLowerCase()}${firstProj.summary.slice(1)}`
    : ''
}

Right now I'm focused on ${profile.direction.learning.charAt(0).toLowerCase()}${profile.direction.learning.slice(1)} I'd be glad to bring steady execution and clear communication to ${company}.

Best,
${profile.fullName}
${profile.onlinePresence.portfolio || profile.onlinePresence.github}`;

  const emphasizedFromProfile = [
    firstExp ? `Led with ${firstExp.role} at ${firstExp.company}` : 'Led with your core bio',
    firstProj ? `Pulled ${firstProj.name} up into Selected Projects` : 'Included portfolio links',
    `Matched ${prioritizedSkills.slice(0, 4).join(', ')} at top of skills`,
  ];

  return {
    tailoredCv,
    coverLetter: coverLetter.trim(),
    emphasizedFromProfile,
  };
}

/**
 * Placeholder function: Replace with real job board search + ranking + tailoring API calls later.
 */
export async function runJobSearch(
  profile: MasterProfile,
  preferences: WorkPreferences,
  existingAppIds: string[],
  existingSecondLookIds: string[],
  sentInCurrentPeriod: number
): Promise<{
  newApplications: JobApplication[];
  newSecondLook: SecondLookJob[];
  skippedDueToLimit: number;
  scannedSources: string[];
}> {
  await sleep(1400);

  const sources =
    preferences.preferredSources.length > 0
      ? preferences.preferredSources
      : ['Indeed', 'FlexJobs'];

  const candidatePool: Array<{
    id: string;
    roleTitle: string;
    company: string;
    location: string;
    source: string;
    compensation: string;
    jobSummary: string;
    fitReason: string;
  }> = [
    {
      id: 'app-fresh-1',
      roleTitle: 'Junior Product Engineer (React & AI Workflows)',
      company: 'HarborNote',
      location: 'Remote',
      source: sources[0] ?? 'FlexJobs',
      compensation: '$46k – $56k / yr',
      jobSummary:
        'Remote documentation startup looking for a junior engineer to craft clean React interfaces and structured LLM summary flows.',
      fitReason:
        'Strong overlap with your BriefDesk structured extraction project and KoraPay onboarding clarity work.',
    },
    {
      id: 'app-fresh-2',
      roleTitle: 'Frontend Developer (TypeScript & Accessibility)',
      company: 'Monarch Ledger',
      location: 'Lagos Hybrid',
      source: sources[1] ?? sources[0] ?? 'Jobberman',
      compensation: '₦700k – ₦900k / mo',
      jobSummary:
        'Fintech bookkeeping team seeking a Lagos-based frontend developer focused on accessible forms and dependable API state handling.',
      fitReason:
        'Direct match for your KoraPay Labs verification flows, PaySplit UI, and Lagos hybrid preference.',
    },
    {
      id: 'app-fresh-3',
      roleTitle: 'Associate UI & Full-Stack Engineer',
      company: 'Loomis Civic',
      location: 'Remote',
      source: sources[2] ?? sources[0] ?? 'Indeed',
      compensation: '$42k – $50k / yr',
      jobSummary:
        'Civic transit software team building low-bandwidth commuter schedules in React, TypeScript, and Node.js.',
      fitReason:
        'Your CampusTransit caching story and Node.js freelance apps map straight to their commuter mission.',
    },
  ];

  const secondLookPool: SecondLookJob[] = [
    {
      id: 'sl-fresh-1',
      roleTitle: 'WordPress & Webflow Studio Assistant',
      company: 'Cedar & Pine Digital',
      location: 'Remote',
      source: sources[0] ?? 'Indeed',
      compensation: '$25 / hr',
      foundAt: 'Just now',
      reason: 'Focuses on template CMS edits, which you listed under roles to avoid.',
      jobSummary:
        'Update client marketing pages in Webflow and WordPress, manage plugin updates, and publish weekly blog posts.',
      applyUrl: 'https://indeed.com/viewjob?example=cedarpine',
    },
  ];

  const availableApps = candidatePool.filter((c) => !existingAppIds.includes(c.id));
  const availableSecondLook = secondLookPool.filter(
    (s) => !existingSecondLookIds.includes(s.id)
  );

  const remainingSlots = Math.max(0, preferences.applicationLimit.count - sentInCurrentPeriod);

  // If reviewBeforeSend is false (auto-send mode), Eddie respects remaining application limit strictly.
  // If reviewBeforeSend is true (draft mode), Eddie still prepares up to remaining limit (or 2 max per scan) without sending.
  const toCreate = preferences.reviewBeforeSend
    ? availableApps.slice(0, 2)
    : availableApps.slice(0, Math.min(2, remainingSlots));

  const skippedDueToLimit = !preferences.reviewBeforeSend
    ? Math.max(0, Math.min(2, availableApps.length) - toCreate.length)
    : 0;

  const newApplications: JobApplication[] = toCreate.map((cand) => {
    const materials = buildTailoredMaterialsFromProfile(
      cand.roleTitle,
      cand.company,
      cand.jobSummary,
      profile
    );
    const autoSend = !preferences.reviewBeforeSend && remainingSlots > 0;
    return {
      id: cand.id,
      roleTitle: cand.roleTitle,
      company: cand.company,
      location: cand.location,
      source: cand.source,
      compensation: cand.compensation,
      foundAt: 'Just now',
      sentAt: autoSend ? 'Sent automatically just now' : undefined,
      status: autoSend ? 'sent' : 'ready_for_review',
      fitLevel: 'Strong fit',
      fitReason: cand.fitReason,
      jobSummary: cand.jobSummary,
      emphasizedFromProfile: materials.emphasizedFromProfile,
      tailoredCv: materials.tailoredCv,
      coverLetter: materials.coverLetter,
    };
  });

  return {
    newApplications,
    newSecondLook: availableSecondLook.slice(0, 1),
    skippedDueToLimit,
    scannedSources: sources,
  };
}

/**
 * Placeholder function: Replace with real AI tailoring call for an overridden Second Look job.
 */
export async function tailorSecondLookJob(
  job: SecondLookJob,
  profile: MasterProfile
): Promise<JobApplication> {
  await sleep(1050);

  const materials = buildTailoredMaterialsFromProfile(
    job.roleTitle,
    job.company,
    job.jobSummary,
    profile
  );

  return {
    id: `app-from-${job.id}`,
    roleTitle: job.roleTitle,
    company: job.company,
    location: job.location,
    source: job.source,
    compensation: job.compensation,
    foundAt: `Promoted from Second Look · ${job.foundAt}`,
    status: 'ready_for_review',
    fitLevel: 'Good fit',
    fitReason: `Promoted by you from Second Look (originally held back: "${job.reason}")`,
    jobSummary: job.jobSummary,
    emphasizedFromProfile: materials.emphasizedFromProfile,
    tailoredCv: materials.tailoredCv,
    coverLetter: materials.coverLetter,
  };
}

/**
 * Placeholder function: Replace with real application submission API later.
 */
export async function submitApplication(application: JobApplication): Promise<JobApplication> {
  await sleep(700);
  return {
    ...application,
    status: 'sent',
    sentAt: 'Sent just now',
  };
}

/**
 * Generates Eddie's warm, grounded reaction to what the user has entered in a Master Profile theme.
 */
export function getEddieReaction(
  themeId: ProfileThemeId,
  profile: MasterProfile
): { title: string; message: string; checklist: { label: string; ready: boolean }[] } {
  switch (themeId) {
    case 'basics': {
      const hasBio = profile.basics.bio.trim().length > 40;
      const hasEdu = profile.basics.education.length > 0;
      const hasExp = profile.basics.workExperience.length > 0;
      const hasSkills = profile.basics.skills.length >= 4;
      const readyCount = [hasBio, hasEdu, hasExp, hasSkills].filter(Boolean).length;

      return {
        title:
          readyCount === 4
            ? 'Solid foundation to tailor from'
            : 'Tell me what you have actually done',
        message:
          readyCount === 4
            ? `I have ${profile.basics.workExperience.length} real roles and ${profile.basics.skills.length} skills to work with. When a job leans toward frontend craft, I'll lead with KoraPay Labs; when it leans full-stack, I'll pull your freelance builds up.`
            : 'Drop in your real experience and skills—even small freelance projects count. I never invent titles or metrics, so every concrete detail here gives me more honest angles to highlight.',
        checklist: [
          { label: 'Short bio', ready: hasBio },
          { label: 'Education', ready: hasEdu },
          { label: 'Work experience', ready: hasExp },
          { label: 'Skills list', ready: hasSkills },
        ],
      };
    }

    case 'online-presence': {
      const hasGithub = profile.onlinePresence.github.trim().length > 8;
      const hasPortfolio = profile.onlinePresence.portfolio.trim().length > 8;
      const hasProjects = profile.onlinePresence.projects.length > 0;
      const hasLinks = profile.onlinePresence.otherLinks.length > 0;

      return {
        title:
          hasProjects && hasGithub
            ? 'Proof beats adjectives every time'
            : 'Add links hiring managers can click',
        message:
          hasProjects && hasGithub
            ? `Having ${profile.onlinePresence.projects.length} concrete projects like ${profile.onlinePresence.projects[0]?.name} lets me swap generic summary lines for real things you shipped.`
            : 'Hiring teams at small product companies love seeing real repos or live builds. Add your GitHub or a couple of projects so I can reference them directly.',
        checklist: [
          { label: 'GitHub profile', ready: hasGithub },
          { label: 'Portfolio URL', ready: hasPortfolio },
          { label: 'Other links', ready: hasLinks },
          { label: 'Featured projects', ready: hasProjects },
        ],
      };
    }

    case 'direction': {
      const hasLearning = profile.direction.learning.trim().length > 20;
      const hasAspirations = profile.direction.aspirations.trim().length > 20;

      return {
        title:
          hasLearning && hasAspirations
            ? 'Clear trajectory for cover letters'
            : 'Help me aim your cover letters',
        message:
          hasLearning && hasAspirations
            ? 'Knowing what you are actively learning helps me write honest cover letters that explain why a junior role fits where you are heading next—without pretending you already know everything.'
            : 'Tell me what you are studying right now and the kind of engineer you want to grow into. It stops your cover letters from sounding generic.',
        checklist: [
          { label: 'What you are learning', ready: hasLearning },
          { label: 'Where you aspire to grow', ready: hasAspirations },
        ],
      };
    }

    case 'personal': {
      const hasStories = profile.personal.stories.length > 0;
      const hasVoice = profile.personal.writingVoice.trim().length > 20;

      return {
        title:
          hasStories && hasVoice
            ? 'This is what makes you sound like you'
            : 'Give me your natural voice',
        message:
          hasStories && hasVoice
            ? `I'm matching your "${profile.personal.writingVoice.split('.')[0]}" style and keeping your ${profile.personal.stories.length} personal stories close. That way no cover letter ever reads like a stiff template.`
            : 'Add a quick story about a problem you cared enough to fix, plus a note on how you naturally write. I use this to keep every cover letter grounded and human.',
        checklist: [
          { label: 'Personal stories', ready: hasStories },
          { label: 'Natural writing voice', ready: hasVoice },
        ],
      };
    }
  }
}
