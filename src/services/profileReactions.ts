import { MasterProfile, ProfileThemeId } from '../types/eddie';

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
            ? `I have ${profile.basics.workExperience.length} real roles and ${profile.basics.skills.length} skills to work with. For each job I'll lead with the experience that matches it best.`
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
            : 'Hiring teams love seeing real repos or live builds. Add your GitHub or a couple of projects so I can reference them directly.',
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
            ? 'Knowing what you are actively learning helps me write honest cover letters that explain why a role fits where you are heading next—without pretending you already know everything.'
            : 'Tell me what you are studying right now and the kind of work you want to grow into. It stops your cover letters from sounding generic.',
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
