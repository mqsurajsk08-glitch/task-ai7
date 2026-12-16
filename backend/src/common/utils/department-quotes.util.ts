export interface TwoLineQuote {
  line1: string;
  line2: string;
}

export interface DailyDepartmentQuote extends TwoLineQuote {
  dateIst: string;
  departmentCode: string;
  departmentName: string;
}

const DEPARTMENT_QUOTE_BANKS: Record<string, TwoLineQuote[]> = {
  ENG: [
    {
      line1: 'Great systems are built one clean commit and careful edge case at a time.',
      line2: 'Precision today prevents tomorrow’s midnight outage.',
    },
    {
      line1: 'True control intelligence begins with understanding the problem deeply.',
      line2: 'Simplify the architecture before you scale the complexity.',
    },
    {
      line1: 'Every bug resolved makes AI7’s platform sharper, faster, and more resilient.',
      line2: 'Own the code you ship as if critical decisions depend on it.',
    },
    {
      line1: 'Clarity in code reflects clarity in engineering thought.',
      line2: 'Write for the teammate who maintains it six months from now.',
    },
    {
      line1: 'Automation multiplies human focus when built on rock-solid fundamentals.',
      line2: 'Test the critical path twice, deploy with calm confidence.',
    },
    {
      line1: 'Small, steady improvements compound into category-defining technology.',
      line2: 'Measure latency, remove friction, and leave every module cleaner.',
    },
    {
      line1: 'Reliability is not a feature added at launch; it is engineered in every layer.',
      line2: 'Respect data integrity and latency in every endpoint.',
    },
    {
      line1: 'Curiosity turns tough technical blockers into breakthroughs.',
      line2: 'Debug with patience, verify with evidence, ship with pride.',
    },
    {
      line1: 'Strong teams review code to elevate both the product and each other.',
      line2: 'Share context generously and keep the build green.',
    },
    {
      line1: 'Speed without stability breaks trust; craftsmanship earns both.',
      line2: 'Make the simple path fast and the edge case safe.',
    },
    {
      line1: 'Observability turns guesswork into decisive engineering control.',
      line2: 'Build tools that tell the truth under real production load.',
    },
    {
      line1: 'Today’s thoughtful refactor is next month’s superpower.',
      line2: 'Keep modules clean, purposeful, and effortless to extend.',
    },
  ],
  OPS: [
    {
      line1: 'Strong culture is built in how we welcome, support, and align every person.',
      line2: 'Clear processes free teams to do their finest work.',
    },
    {
      line1: 'Every onboarding moment sets the tone for someone’s journey at AI7.',
      line2: 'Lead with empathy, fairness, and dependable follow-through.',
    },
    {
      line1: 'Operational excellence is silent when everything runs smoothly for the team.',
      line2: 'Notice the details others overlook and remove daily friction.',
    },
    {
      line1: 'People thrive where expectations are clear and recognition is timely.',
      line2: 'Turn daily check-ins into moments of genuine alignment.',
    },
    {
      line1: 'Consistency in attendance, feedback, and support builds lasting organizational trust.',
      line2: 'Steady stewardship keeps the entire company moving as one team.',
    },
    {
      line1: 'Great operations turn ambitious company goals into calm daily habits.',
      line2: 'Listen closely, resolve blockers early, and document clearly.',
    },
    {
      line1: 'Helping one teammate succeed lifts the velocity of the whole workspace.',
      line2: 'Balance high standards with warmth in every interaction.',
    },
    {
      line1: 'Transparency transforms policies into shared commitment.',
      line2: 'Communicate early, act fairly, and stay approachable.',
    },
    {
      line1: 'Every intern mentored today is a future builder of AI7 tomorrow.',
      line2: 'Invest patience now to multiply capability across teams.',
    },
    {
      line1: 'Order in operations gives creativity room to breathe.',
      line2: 'Keep records accurate, approvals prompt, and teams connected.',
    },
    {
      line1: 'Resilience grows when people know someone has their back.',
      line2: 'Check in with sincerity and clear the path ahead.',
    },
    {
      line1: 'One team, one workspace starts with smooth coordination behind the scenes.',
      line2: 'Make every workflow simple, humane, and predictable.',
    },
  ],
  CRM: [
    {
      line1: 'Every lasting deal begins by listening closely to what the customer truly needs.',
      line2: 'Solve real operational pain and revenue follows naturally.',
    },
    {
      line1: 'Consistent follow-ups turn good conversations into trusted partnerships.',
      line2: 'Never let a warm lead cool down when a two-minute update builds trust.',
    },
    {
      line1: 'Confidence comes from knowing AI7’s value and respecting the client’s time.',
      line2: 'Bring clarity, metrics, and honesty to every sales call.',
    },
    {
      line1: 'Rejection is simply data guiding you toward the right enterprise fit.',
      line2: 'Stay curious, refine your pitch, and keep moving the pipeline forward.',
    },
    {
      line1: 'Great account executives sell outcomes, not just software features.',
      line2: 'Show how control intelligence saves hours and sharpens decisions.',
    },
    {
      line1: 'Clean pipeline notes today make tomorrow’s closing call effortless.',
      line2: 'Update every stage thoughtfully and honor every promise made.',
    },
    {
      line1: 'Trust is earned in the small details between the demo and the signature.',
      line2: 'Respond swiftly, prepare thoroughly, and champion your client.',
    },
    {
      line1: 'Growth accelerates when preparation meets genuine human connection.',
      line2: 'Know the prospect’s industry as deeply as our own solution.',
    },
    {
      line1: 'A healthy pipeline reflects disciplined daily outreach and authentic curiosity.',
      line2: 'Focus on quality conversations over rushed checkboxes.',
    },
    {
      line1: 'Every won deal expands AI7’s footprint and fuels the entire team’s mission.',
      line2: 'Aim for long-term client success, not just a single contract.',
    },
    {
      line1: 'Follow through on schedule, and prospects recognize reliability before buying.',
      line2: 'Your reliability is our strongest competitive advantage.',
    },
    {
      line1: 'Turn every discovery meeting into clear next steps and mutual momentum.',
      line2: 'Lead with insight, listen with intent, close with integrity.',
    },
  ],
  GENERAL: [
    {
      line1: 'Focused execution on one meaningful priority beats rushing through ten distractions.',
      line2: 'Start the day clear, finish the day proud of what moved forward.',
    },
    {
      line1: 'Excellence at AI7 is a daily habit built through ownership and honesty.',
      line2: 'Keep standards high, communicate openly, and deliver what you commit.',
    },
    {
      line1: 'Progress compounds fastest when teams share context without ego.',
      line2: 'Ask early when blocked, help quickly when asked.',
    },
    {
      line1: 'Consistency beats intensity over every quarter and every project.',
      line2: 'Show up prepared, complete the key task, and document what you learned.',
    },
    {
      line1: 'Your daily discipline shapes the reliability of the whole company.',
      line2: 'Small acts of care create extraordinary workplace momentum.',
    },
    {
      line1: 'Clarity turns complex goals into calm, achievable steps.',
      line2: 'Decide what matters most today and give it your best attention.',
    },
    {
      line1: 'Growth happens at the edge of comfortable work and honest reflection.',
      line2: 'Learn something sharper today than you knew yesterday.',
    },
    {
      line1: 'Accountability is quiet confidence in action.',
      line2: 'Own the outcome, respect the deadline, uplift the team.',
    },
    {
      line1: 'One team, one workspace works best when everyone protects shared time.',
      line2: 'Be crisp in updates, thorough in craft, generous in credit.',
    },
    {
      line1: 'Every challenge holds an opportunity to leave our systems stronger.',
      line2: 'Stay calm under pressure and solve from first principles.',
    },
    {
      line1: 'Great work feels effortless to the user because someone cared deeply behind it.',
      line2: 'Put craft into every detail you touch today.',
    },
    {
      line1: 'Finish today cleanly so tomorrow begins with clarity instead of catch-up.',
      line2: 'Update your tasks, share your report, and recharge well.',
    },
  ],
};

function getIstDayNumber(dateIst: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIst);
  if (!match) {
    return Math.floor(Date.now() / 86400000);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function hashCode(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Returns a deterministic daily 2-line inspirational quote matched to the user's department.
 * Advances to a different quote each calendar day (IST).
 */
export function getDailyDepartmentQuote(
  departmentCode: string | null | undefined,
  departmentName: string | null | undefined,
  dateIst: string,
): DailyDepartmentQuote {
  const normalizedCode = (departmentCode || 'GENERAL').trim().toUpperCase();
  const bank = DEPARTMENT_QUOTE_BANKS[normalizedCode] || DEPARTMENT_QUOTE_BANKS.GENERAL;
  const dayOffset = getIstDayNumber(dateIst);
  const deptOffset = DEPARTMENT_QUOTE_BANKS[normalizedCode] ? 0 : hashCode(normalizedCode);
  const quote = bank[(dayOffset + deptOffset) % bank.length];

  return {
    dateIst,
    departmentCode: normalizedCode,
    departmentName: departmentName?.trim() || 'AI7 Workspace',
    line1: quote.line1,
    line2: quote.line2,
  };
}
