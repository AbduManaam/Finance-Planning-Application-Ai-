/**
 * English strings. Every user-visible string lives here and in ml.ts, so the
 * Malayalam (and later Hindi) translations stay complete. ml.ts is typed
 * against this table, so a missing translation fails the type check.
 */
export const en = {
  appName: 'PayPlan',
  tagline: 'Plan · Track · Ask',
  engineReady: 'Money engine ready',
  engineFailed: 'The money engine could not start. Please reinstall PayPlan.',
  migrationNote: 'React Native preview build',

  common: {
    back: 'Back',
    next: 'Next',
    done: 'Done',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    edit: 'Edit',
    remove: 'Remove',
    stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
    rupee: '₹',
    somethingWrong: 'Something went wrong. Please try again.',
    skip: 'Skip for now',
  },

  auth: {
    headline: 'Your money plan, safe and private',
    body: 'Sign in to back up your plan and restore it on a new phone.',
    google: 'Continue with Google',
    or: 'or',
    emailLabel: 'Email address',
    emailPlaceholder: 'you@example.com',
    passwordLabel: 'Password',
    newPasswordLabel: 'New password (10+ characters)',
    currentPasswordLabel: 'Current password',
    tokenLabel: 'Verification or reset link / token',
    tokenPlaceholder: 'Paste link or token from email',
    signIn: 'Sign in',
    createAccount: 'Create account',
    haveAccount: 'Already have an account? Sign in',
    forgotPassword: 'Forgot password?',
    forgotTitle: 'Reset your password',
    sendResetLink: 'Send reset link',
    haveResetToken: 'I have a reset link',
    resetPassword: 'Reset password',
    verifyEmailTitle: 'Verify your email',
    verifyEmail: 'Verify email',
    verifyWithGoogle: 'Verify with Google',
    haveVerifyToken: 'I have a verification link',
    resendVerification: 'Resend verification email',
    resendIn: (seconds: number) => `Resend available in ${seconds}s`,
    backToSignIn: 'Back to sign in',
    registerNotice:
      'If this email can be registered, we sent a verification link. Check your inbox.',
    forgotNotice:
      'If an eligible password account exists, we sent a reset link. Check your inbox.',
    verifiedNotice: 'Email verified. You can sign in now.',
    resetSuccessNotice: 'Password updated. Sign in with your new password.',
    resendNotice:
      'If your account still needs verification, a fresh link was sent.',
    noAccount: 'Continue without an account',
    noAccountHint:
      'Everything works offline. You can sign in later from Settings.',
    legal: 'By continuing you agree to the Terms and Privacy Policy.',
    privacy: 'Your SMS and spending never leave this phone.',
    errors: {
      unavailable:
        'Sign-in isn’t available in this version yet. You can continue without an account.',
      cancelled: 'Sign-in was cancelled.',
      no_google_account:
        'There is no Google account on this phone. Add one in phone Settings, or sign in with email.',
      google_failed:
        'Google sign-in didn’t work. Try again, or sign in with email.',
      network: 'No connection. Check your internet and try again.',
      invalid_email: 'Enter a valid email address.',
      invalid_password: 'Password must be 10 to 128 characters.',
      password_required: 'Enter your password.',
      token_required: 'Paste the link or token from your email.',
      invalid_credentials: 'Email or password is incorrect.',
      email_not_verified: 'Verify your email address before signing in.',
      account_link_required:
        'An account with this email already uses a password. Sign in with your email and password first, then link Google in Account settings.',
      google_already_linked:
        'Google sign-in is already linked to this account or another PayPlan account.',
      email_mismatch:
        'The Google account email does not match your PayPlan email address.',
      consent_required:
        'Confirm you want to link Google sign-in to your account.',
      account_blocked: 'This account is blocked. Contact support.',
      invalid_token: 'This link is invalid or has expired. Request a new one.',
      validation_error: 'Check your input and try again.',
      password_reuse: 'Choose a new password you have not used currently.',
      rate_limited: (seconds?: number) =>
        seconds && seconds > 0
          ? `Too many attempts. Try again in ${seconds}s.`
          : 'Too many attempts. Wait a few minutes and try again.',
      service_unavailable:
        'Account service is temporarily unavailable. Your offline plan still works.',
      unknown: 'Something went wrong. Please try again.',
    },
  },

  account: {
    sectionTitle: 'Account',
    signInTitle: 'Sign in or create account',
    signInBody:
      'Back up your plan and sync settings across devices. Everything works offline without an account.',
    myAccountTitle: 'My account',
    myAccountBody: 'Profile, sign-in methods, devices and log out',
    title: 'My account',
    verifiedBadge: 'Email verified',
    unverifiedBadge: 'Email not verified',
    preferredLanguage: 'Preferred language',
    langEn: 'English',
    langMl: 'Malayalam',
    langHi: 'Hindi',
    signInMethods: 'Sign-in methods',
    methodPassword: 'Email & password',
    methodGoogle: 'Google',
    linkGoogleTitle: 'Link Google account',
    linkGoogleBody: 'Add Google sign-in using your current password.',
    linkGoogleConsent: 'I confirm I want to link Google sign-in to my account',
    linkGooglePasswordLabel: 'Current password',
    linkGoogleButton: 'Link Google account',
    linkGoogleSuccess: 'Google sign-in linked to your account.',
    manageDevicesTitle: 'Manage devices',
    manageDevicesBody: 'Active sessions signed in to your account',
    currentDeviceBadge: 'Current device',
    revokeDevice: 'Revoke',
    revokeConfirmTitle: 'Revoke this device?',
    revokeConfirmBody:
      'This session will be signed out. Your financial data on this phone stays untouched.',
    revokeCurrentConfirmBody:
      'This is your current device. You will be signed out without affecting your offline financial plan.',
    logout: 'Log out',
    logoutAll: 'Log out of all devices',
    deleteAccount: 'Delete account',
    logoutAllConfirmTitle: 'Log out everywhere?',
    logoutAllConfirmBody:
      'All active sessions on every device will be signed out. Your local financial data stays safe.',
    confirm: 'Confirm',
    cancel: 'Cancel',
    loading: 'Loading account…',
    retry: 'Retry',
    noSessions: 'No active sessions found.',
    sessionRevokedNotice: 'Device session revoked.',
    errors: {
      session_not_found: 'That session is no longer active.',
      rate_limited: (seconds?: number) =>
        seconds && seconds > 0
          ? `Too many attempts. Try again in ${seconds}s.`
          : 'Too many attempts. Wait a moment and try again.',
      network: 'No connection. Check your internet and try again.',
      service_unavailable: 'Account service is temporarily unavailable.',
      unauthorized: 'Your session ended. Sign in again.',
      account_blocked: 'This account is blocked.',
      invalid_credentials: 'Current password is incorrect.',
      google_already_linked:
        'Google sign-in is already linked to this account or another PayPlan account.',
      email_mismatch:
        'The Google account email does not match your PayPlan email address.',
      google_failed: 'Google sign-in did not work. Try again.',
      consent_required: 'Confirm you want to link Google sign-in first.',
      password_required: 'Enter your current password.',
      unknown: 'Could not update account. Try again.',
    },
  },

  welcome: {
    title: 'Plan your salary',
    titleAccent: 'in 2 minutes',
    body: 'Split your income with a simple rule, track spending automatically, and ask before you buy.',
    trustTitle: 'We never hold your money.',
    trustBody: 'We only help you plan and track it.',
    chooseLanguage: 'Choose your language',
    start: 'Start',
  },

  language: {
    en: 'English',
    enNative: 'English',
    ml: 'Malayalam',
    mlNative: 'മലയാളം',
    hi: 'Hindi',
    hiNative: 'हिन्दी',
  },

  font: {
    title: 'Pick a font',
    subtitle: 'You can change it any time in Settings.',
    sample: '₹675 a day to spend',
    next: 'Next',
    names: {
      system: "Your phone's font",
      inter: 'Inter',
      jakarta: 'Plus Jakarta Sans',
      serif: 'Source Serif',
    },
    details: {
      system: 'The font your phone uses everywhere',
      inter: 'Clean and professional',
      jakarta: 'Professional, a little rounder',
      serif: 'Classic, like a book',
    },
  },

  age: {
    title: 'How old are you?',
    subtitle: 'This helps us suggest a plan that fits.',
    bands: {
      '18_24': '18–24',
      '25_34': '25–34',
      '35_44': '35–44',
      '45_59': '45–59',
      '60_plus': '60+',
    },
    under18: 'Under 18',
    under18Note: 'PayPlan is for people aged 18 and over for now.',
  },

  occupation: {
    title: 'What best describes you?',
    subtitle: 'Pick the closest one.',
    options: {
      student: 'Student',
      first_job: 'First job',
      salaried: 'Salaried professional',
      family: 'Family / mid-career',
      freelancer: 'Freelancer / gig worker',
      retired: 'Retired',
      other: 'Something else',
    },
  },

  income: {
    title: 'Where does your money come from?',
    subtitle: 'Add every income. An estimate is fine.',
    addFirst: 'Add your first income',
    addAnother: 'Add another source',
    sheetTitle: 'Add income',
    sheetTitleAnother: 'Add another income',
    type: 'Type',
    amountMonthly: 'Amount a month',
    amountEstimate: 'Usual amount (an estimate is fine)',
    minimum: 'Lowest normal month',
    minimumHint: 'We plan on this, so a slow month never breaks the plan.',
    frequency: 'How often does it come?',
    monthly: 'Monthly',
    irregular: 'Irregular',
    payDay: 'Usual pay day (1–31)',
    monthlyOn: (day: number) => `Monthly · on the ${day}`,
    irregularAbout: 'Irregular',
    types: {
      salary: 'Salary',
      freelance: 'Freelance',
      business: 'Business',
      pension: 'Pension',
      rent: 'Rent received',
      allowance: 'Pocket money',
      other: 'Other',
    },
  },

  fixed: {
    title: 'What do you pay every month, no matter what?',
    subtitle: 'Rent, EMI, bills. You can add more later.',
    none: 'I have no fixed costs',
    addOwn: '+ Add your own',
    sheetTitle: 'Add your own fixed cost',
    sheetSubtitle: 'Anything you pay no matter what: gym, hostel, school fees…',
    name: 'Name',
    amount: 'Amount',
    dueDay: 'Due day',
    dueOn: (day: number) => `Due on ${day}`,
    dueMonth: 'Next due month (for reminders)',
    pickDueMonth: 'Pick next due month',
    dueMonthHint: 'Choose month for bill alert',
    noDueMonth: 'Skip reminder — choose later',
    dueOnMonth: (day: number, month: string) => `Due ${day} (${month})`,
    repeats: 'Repeats',
    repeatEvery: {
      1: 'Monthly',
      2: 'Every 2 months',
      3: 'Every 3 months',
      6: 'Every 6 months',
      12: 'Yearly',
    } as Record<number, string>,
    notMonthlyHint: 'Not monthly? We set a little aside every month.',
    setAside: (amount: string) => `Sets aside ${amount} a month`,
    add: 'Add fixed cost',
    presets: {
      rent: 'Rent',
      emi: 'EMI',
      bills: 'Bills',
      insurance: 'Insurance',
      phone_internet: 'Phone & internet',
      school_fees: 'School fees',
      family_support: 'Family support',
    },
  },

  goal: {
    title: 'Saving for something?',
    subtitle: 'Pick one goal for your plan. You can change it any time.',
    v1Limit:
      'PayPlan v1 supports 1 goal alongside your emergency fund (up to 5 in v2). Edit or remove your goal to change it.',
    yourOwn: 'Your own',
    saved: 'Saved so far (optional)',
    savedReadOnlyNote:
      'Recorded balance is tracked in Goal details. Use Record savings or Withdraw there to update it.',
    saveGoal: 'Add goal',
    moveUp: (name: string) => `Move ${name} up`,
    moveDown: (name: string) => `Move ${name} down`,
    savedOf: (saved: string) => `${saved} saved`,
    name: 'Goal name',
    target: 'Target amount',
    targetDate: 'Target date (optional)',
    pickDate: 'Pick a month',
    setDate: 'Set date',
    noDate: 'No date — let the app decide',
    dateCheckNote: "We'll check this date as soon as your plan is ready.",
    skip: 'Skip for now',
    presets: {
      trip: 'Trip',
      bike: 'Bike',
      phone: 'Phone',
      wedding: 'Wedding',
      course: 'Course',
    },
    months: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
    monthsLong: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
  },

  payer: {
    title: 'Which income pays your fixed costs?',
    subtitle: 'Rent, EMI and bills come out of this one first.',
    suggested: 'Suggested',
    hint: "If it's ever not enough, the rest comes from your next-largest income.",
  },

  plan: {
    chooseTitle: 'Pick a plan for your money',
    chooseSubtitle: (toPlan: string) =>
      `After fixed costs you have ${toPlan} a month to plan.`,
    breakdown: (income: string, fixed: string, toPlan: string) =>
      `Income ${income} − Fixed costs ${fixed} = ${toPlan} left to plan.`,
    zeroToPlan:
      'Nothing is left to plan after fixed costs. Add more income or lower a fixed cost to see amounts here.',
    editIncome: 'Edit income',
    editFixedCosts: 'Edit fixed costs',
    recommended: 'Recommended for you',
    advanced: 'Advanced',
    perMonth: 'a month',
    perWeek: 'a week',
    perDay: 'a day',
    day: 'Day',
    week: 'Week',
    month: 'Month',
    youCanSpend: 'You can spend',
    youSetAside: 'You’ll set aside',
    yourSplit: 'Your split',
    howItWorks: 'How it works',
    appliedTo: (toPlan: string) =>
      `Applied to ${toPlan}, what’s left after fixed costs.`,
    whereSavingsGo: 'Where your savings go',
    savingsOrder: (amount: string) => `${amount} a month, in this order.`,
    readyBy: 'Ready by',
    notWithinYears: 'Not within 50 years',
    alreadyThere: 'Already there',
    goodFor: 'Good for',
    tradeOff: 'Trade-off',
    chooseThis: 'Choose this rule',
    confirmTitle: 'Fix this rule?',
    confirmBody: (rule: string) =>
      `You’re fixing ${rule} for your income. You can change it any time.`,
    confirm: 'Confirm',
    goBack: 'Go back',
    saved: (rule: string) => `Plan saved: ${rule}`,
    alreadyChangedToday: (date: string) =>
      `You changed your plan today. You can change it again on ${date}.`,
    shortfall: (amount: string) =>
      `Your fixed costs are ${amount} more than your income. Lower a cost or add income to make a plan.`,
    noIncome: 'Add an income first, so there is something to plan.',
    engineFailed: 'The plan could not be worked out. Please try again.',
    customTitle: 'Set your own split',
    customSubtitle: 'Drag each part. The total must be 100%.',
    total: (percent: number) => `Total ${percent}%`,
    perfect: 'Perfect',
    over: (percent: number) => `Over by ${percent}%`,
    under: (percent: number) => `Add ${percent}%`,
    overNote: (amount: string, toPlan: string) =>
      `That is ${amount} more than the ${toPlan} you have to plan. Lower a part.`,
    underNote: (amount: string) => `${amount} has no part yet. Raise a part.`,
    floorWarning: (daily: string, floor: string) =>
      `This leaves ${daily} a day to spend — below your ${floor} a day comfort floor.`,
    quickPresets: 'Quick presets',
    tightBudget: 'Tight budget',
    zeroTitle: 'Give every rupee a job',
    leftToPlan: 'Left to plan',
    everyRupeeHasJob: 'Every rupee has a job',
    ofAmount: (amount: string) => `of ${amount}`,
    addJob: 'Add a job',
    jobIdeas: 'Ideas: Course, Emergency, Eating out, Family, Phone.',
    jobName: 'Job name',
    jobAmount: 'Amount',
    jobKind: 'This money is for',
    tooMuch: 'That is more than what is left to plan.',
    readyTitle: 'Your plan is ready',
    readySubtitle: (month: string) => `${month} · starts today`,
    safeToSpendToday: 'Safe to spend today',
    forDays: (amount: string, days: number) => `${amount} for ${days} days`,
    goHome: 'Go to Home',
    rules: {
      r50: {
        name: '50·30·20',
        about: 'Half for needs, a third for wants, a fifth saved.',
        suits: 'Families, and anyone who wants needs and wants kept apart.',
        tradeoff:
          'Saves less than the other plans, but the spending is the most comfortable.',
      },
      r75: {
        name: '75·15·10',
        about: 'Three quarters to spend, 15% invested, 10% saved.',
        suits: 'A first job or a steady salary.',
        tradeoff: 'A simple start, but goals fill slowly.',
      },
      r80: {
        name: '80·20',
        about: 'Two buckets only: spend and save.',
        suits: 'Students and anyone on a pension, where simple matters more.',
        tradeoff: 'Nothing is invested, so money does not grow.',
      },
      jars: {
        name: '6 Jars',
        about:
          'Six jars: needs, play, learning, savings, investing and giving.',
        suits: 'Anyone who wants learning and giving planned, not left over.',
        tradeoff: 'Six buckets to keep an eye on instead of three.',
      },
      custom: {
        name: 'Custom',
        about: 'Your own percentages for spend, invest and save.',
        suits: 'Anyone with a goal and a date who needs the numbers to fit it.',
        tradeoff: 'You set it, so you check it: the parts must add up to 100%.',
      },
      zero: {
        name: 'Zero-based',
        about: 'Every rupee gets a named job until ₹0 is left.',
        suits: 'Freelance or business income that differs every month.',
        tradeoff:
          'The most control, and the most to do each time money arrives.',
      },
    },
    buckets: {
      Spend: 'Spend',
      Invest: 'Invest',
      Save: 'Save',
      Needs: 'Needs',
      Wants: 'Wants',
      Savings: 'Savings',
      Necessities: 'Necessities',
      Play: 'Play',
      Education: 'Education',
      'Long-term savings': 'Long-term savings',
      'Financial freedom': 'Financial freedom',
      Give: 'Give',
    } as Record<string, string>,
    kinds: { spend: 'Spending', invest: 'Investing', save: 'Saving' },
  },

  goalRoadmap: {
    openButton: 'See monthly roadmap',
    title: 'Goal savings roadmap',
    subtitle: (target: string, actualSaved: string) =>
      `Target ${target} · Actual saved ${actualSaved} (unchanged)`,
    projectedBadge:
      'Projected forecast only — actual saved balances stay unchanged and PayPlan does not move money.',
    priorityFirst:
      'Priority #1: receives available monthly goal savings first.',
    priorityOrder: (rank: number, higherNames: string) =>
      `Priority #${rank}: savings go to higher-priority goals (${higherNames}) first before contributing here.`,
    assumptionsTitle: 'Forecast assumptions',
    assumptionRate: (rate: string) => `Planned pool: ${rate} a month.`,
    assumptionVaryingRate: (first: string, later: string) =>
      `Planned pool: ${first} this month, then ${later} a month.`,
    assumptionInvestCounts:
      'Includes both Save and Invest buckets toward goals.',
    assumptionSaveOnly: 'Includes the Save bucket only.',
    assumptionFirstCycleFull:
      'Full first-cycle savings is assumed when partial-cycle capacity is unknown.',
    assumptionFirstCycleFunded: (amount: string) =>
      `Current-cycle remaining goal commitment: ${amount} (based on your reported available funds above recorded savings).`,
    assumptionCycleAdjusted:
      'Month 1 uses your confirmed salary amount for this cycle.',
    assumptionTargetRule:
      'Ready-by is the month whose contribution completes the goal (50-year max horizon).',
    loading: 'Loading projected monthly roadmap…',
    failed: 'Could not calculate the goal roadmap right now.',
    alreadyDone:
      'Already reached in your actual saved amount — ₹0 more needed.',
    noSavingsNote:
      'Planned goal contribution is ₹0 a month, so no completion month is projected within 50 years.',
    horizonNote: (shown: number, total: number) =>
      `Showing first ${shown} of ${total} simulated months (50-year horizon limit reached).`,
    showingMonths: (shown: number, total: number) =>
      `Showing first ${shown} of ${total} projected months.`,
    showAllMonths: 'Show all projected months',
    monthPool: (pool: string) => `Pool ${pool}`,
    opening: (amount: string) => `Projected opening: ${amount}`,
    contribution: (amount: string) => `Planned contribution: +${amount}`,
    closing: (amount: string) => `Projected closing: ${amount}`,
    remaining: (amount: string) => `Remaining: ${amount}`,
    unallocated: (amount: string) => `Unallocated pool: ${amount}`,
    filledHigher: '₹0 here — pool went to higher-priority goal(s) first.',
  },
  goalCheck: {
    title: 'Goal date check',
    onTrackBadge: 'On track',
    needsMoreBadge: (gap: string) => `+${gap}/mo needed`,
    floorBadge: 'Daily floor',
    thisPlanLabel: 'Current plan',
    neededLabel: (target: string) => `Needed · ${target}`,
    perMonth: (amount: string) => `${amount}/mo`,
    readyNote: (ready: string) => `Ready by ${ready}`,
    dailyNote: (daily: string) => `${daily}/day safe`,
    noStandardNote: 'No standard split reaches this date.',
    onTrack: (goal: string, target: string, ready: string) =>
      `${goal} is on track for ${target} (ready by ${ready}).`,
    shortStandard: (
      goal: string,
      target: string,
      needed: string,
      current: string,
    ) =>
      `${goal} by ${target} needs ${needed}/month; this plan puts ${current}/month toward goals.`,
    suggestStandard: (
      rule: string,
      daily: string,
      target: string,
      readyNow: string,
    ) =>
      `Switch to ${rule} (${daily}/day) to reach ${target}, instead of ${readyNow}.`,
    switchTo: (rule: string) => `Switch to ${rule}`,
    shortCustom: (
      goal: string,
      target: string,
      needed: string,
      current: string,
    ) =>
      `${goal} by ${target} needs ${needed}/month (saving ${current}/month now); no standard rule fits.`,
    suggestCustom: (
      approx: string,
      daily: string,
      target: string,
      readyNow: string,
    ) =>
      `Try Custom ${approx} (${daily}/day) to reach ${target}, instead of ${readyNow}.`,
    applyCustom: (approx: string) => `Use Custom ${approx}`,
    editCustom: 'Adjust in Custom',
    floorTitle: (goal: string, target: string, floor: string) =>
      `No split reaches ${goal} by ${target} above ${floor}/day`,
    floorBody: (floor: string, readyNow: string) =>
      `Any faster split leaves less than your ${floor}/day comfort floor. On this plan it is ready by ${readyNow}. You can move the date or target instead.`,
    floorUnreachable: (floor: string) =>
      `Any faster split leaves less than your ${floor}/day comfort floor. Edit the goal to set a smaller target or later date.`,
    editGoal: 'Edit goal',
    keepCurrent: 'Keep my plan',
    keptNote: (goal: string, readyNow: string) =>
      `Keeping this plan — ${goal} will be ready by ${readyNow}.`,
  },

  change: {
    title: 'Change your plan',
    fromTo: (from: string, to: string) => `${from} → ${to}`,
    changeTo: 'Change to this plan',
    openChange: 'Change plan',
    whenTitle: 'When should it start?',
    now: 'Right now',
    nextMonth: (date: string) => `Next month (${date})`,
    pickMonth: 'Pick a month',
    nowNotAllowed:
      'A change right now needs a percentage plan on both sides, and a month that is still running. Pick a month instead.',
    beforeAfter: 'Before → after',
    spendLeftNow: 'Spend left this month',
    spendMonth: 'Spend a month',
    safeDaily: 'Safe to spend a day',
    row: (before: string, after: string) => `${before} → ${after}`,
    moved: (kind: string, amount: string) => `${kind}: ${amount}`,
    restOfMonth: 'For the rest of this month only. Money already spent stays.',
    overLimit: (amount: string) =>
      `This month’s spends are already ${amount} over the new limit. That much will show as overspent.`,
    goalDates: 'Goal dates',
    startsOn: (date: string) => `Starts on ${date}.`,
    replaces: (date: string) =>
      `This replaces the change you saved for ${date}.`,
    nothingYet: 'Nothing changes until you tap Apply.',
    apply: 'Apply',
    failed: 'The change could not be worked out. Please try again.',
    notSaved: 'The change could not be saved. Please try again.',
    scheduledTitle: 'Plan change saved',
    scheduledBody: (rule: string, date: string) => `${rule} starts on ${date}.`,
    edit: 'Edit',
    cancelChange: 'Cancel change',
    cancelled: 'The change was cancelled. Your plan carries on.',
    history: 'Plan history',
    historyRow: (rule: string, date: string) => `${rule} from ${date}`,
    reasons: {
      onboarding: 'First plan',
      mid_month: 'Changed right now',
      next_month: 'From next month',
      future_month: 'From a later month',
      goal_fix: 'Changed to reach a goal',
      cancel: 'Scheduled change cancelled',
    },
  },

  ask: {
    title: 'Ask PayPlan',
    open: 'Ask',
    intro:
      'Ask about your plan. Every number comes from your own plan, worked out on this phone.',
    placeholder: 'Type a question, like “Can I afford ₹1,200 today?”',
    send: 'Ask',
    you: 'You',
    loading: 'Getting your plan ready…',
    note: 'PayPlan never gives investment, tax or legal advice.',
    starters: {
      'limit.today': 'What can I spend today?',
      'afford.today': (amount: string) => `Can I afford ${amount} today?`,
      'afford.one_off': (amount: string) => `Can I afford a ${amount} phone?`,
      'limit.week': 'What’s left this week?',
      'review.month_to_date': 'How much have I spent this month?',
      'bucket.left': 'How much is left in the Spend bucket?',
      'goal.ready_date': (goal: string) => `When will ${goal} be ready?`,
      'goal.remaining': (goal: string) =>
        `How much more do I need for ${goal}?`,
      'bill.next_due': 'When is the next bill due?',
      'cycle.payday': 'When does my salary come?',
      more: {
        saved: 'How much have I saved this month?',
        billsTotal: 'How much in bills this month?',
      },
      'goal.any': 'my goal',
    },
    verdict: { ok: 'OK', tight: 'Tight', not_now: 'Not now' },
    afford: {
      ok: (price: string) => `Yes, ${price} fits your plan.`,
      tight: (price: string) =>
        `You can, but ${price} makes the rest of the month tight.`,
      not_now: (price: string) =>
        `Not now: ${price} is more than your Spend left.`,
      daily: (before: string, after: string) =>
        `Safe to spend a day: ${before} → ${after}`,
      week: (amount: string, days: number) =>
        days === 7
          ? `Safe for the next 7 days after it: ${amount}`
          : `Safe for the last ${days} days after it: ${amount}`,
      spendLeftAfter: (amount: string) => `Spend left after it: ${amount}`,
      fundedLimitNote: (cap: string) =>
        `Based on your reported available funds (${cap} left after bills & savings).`,
      overBy: (amount: string) => `It is ${amount} more than Spend left.`,
      fund: (perMonth: string, months: number) =>
        `Save for it instead: ${perMonth} a month for ${months} months, from your goal money.`,
      shift: (goal: string, before: string, after: string) =>
        `${goal} moves from ${before} to ${after}.`,
      noShift: 'Your goal dates stay the same.',
    },
    today: (daily: string) => `You can spend ${daily} today.`,
    todayDetail: (days: number) =>
      `That keeps your Spend even over the ${days} days left this month.`,
    week: (amount: string, days: number) =>
      days === 7
        ? `${amount} is safe for the next 7 days.`
        : `${amount} is left for the last ${days} days of this month.`,
    monthToDate: (spent: string, plan: string) =>
      `You’ve spent ${spent} of your ${plan} Spend this month.`,
    monthToDatePercent: (percent: number) => `That’s ${percent}% of the plan.`,
    spendLeft: (amount: string) => `${amount} is left in Spend.`,
    spendLeftDays: (days: number) => `For ${days} more days this month.`,
    goalDate: (goal: string, month: string) =>
      `${goal} will be ready by ${month}.`,
    goalReached: (goal: string) => `${goal} is already reached.`,
    goalUnreachable: (goal: string) =>
      `${goal} can’t be reached with what your plan sets aside now.`,
    goalPerMonth: (amount: string) =>
      `Your plan sends ${amount} a month to goals.`,
    goalLeft: (amount: string, goal: string) =>
      `You need ${amount} more for ${goal}.`,
    goalLeftMonths: (months: number, month: string) =>
      months === 1
        ? `At today’s pace that’s about 1 month (${month}).`
        : `At today’s pace that’s about ${months} months (${month}).`,
    noGoal: 'You have no goals yet. Add one from Home.',
    bill: (name: string, day: string) => `${name} is due on ${day}.`,
    billAmount: (amount: string, days: number) =>
      days === 0
        ? `${amount}, due today.`
        : days === 1
        ? `${amount}, due tomorrow.`
        : `${amount}, in ${days} days.`,
    noBill: 'You have no fixed costs in your plan.',
    payday: (day: string) => `Your next month starts with salary on ${day}.`,
    paydayDays: (days: number) =>
      days === 0
        ? 'That’s today.'
        : days === 1
        ? 'That’s tomorrow.'
        : `That’s ${days} days away.`,
    refuse:
      'I can’t help with investments, tax, loans or legal questions. Please ask a registered adviser. I can tell you how much your plan leaves free each month.',
    unknown:
      'I can’t answer that yet. Try one of these questions about your plan:',
    failed: 'The numbers could not be worked out. Please try again.',
    recurring: {
      ok: (perDay: string, days: number, total: string) =>
        `Yes: ${perDay} a day for ${days} days is ${total}, and it fits.`,
      tight: (perDay: string, days: number, total: string) =>
        `You can: ${perDay} a day for ${days} days is ${total}, but the month gets tight.`,
      not_now: (perDay: string, days: number, total: string) =>
        `Not now: ${perDay} a day for ${days} days is ${total}, more than Spend left.`,
    },
    newEmi: (amount: string, before: string, after: string) =>
      `With a ${amount} EMI, Spend a month goes from ${before} to ${after}.`,
    dailyChange: (before: string, after: string) =>
      `Safe to spend a day: ${before} → ${after}`,
    dailyMonthChange: (before: string, after: string) =>
      `A day over a full month: ${before} → ${after}`,
    streakNone: (limit: string) =>
      `Yesterday went over ${limit}, so your streak starts again today.`,
    spendMonthChange: (before: string, after: string) =>
      `Spend a month: ${before} → ${after}`,
    addCostLater:
      'Nothing is saved. Add it as a fixed cost from Home when it starts.',
    topUp: {
      ok: (amount: string, goal: string) =>
        `Yes, putting ${amount} into ${goal} today is fine.`,
      tight: (amount: string, goal: string) =>
        `You can put ${amount} into ${goal}, but the month gets tight.`,
      not_now: (amount: string, goal: string) =>
        `Not now: ${amount} for ${goal} is more than your Spend left.`,
    },
    yesterday: (total: string) => `You spent ${total} yesterday.`,
    yesterdayNone: 'You spent nothing yesterday.',
    item: (amount: string, name: string) => `${amount} · ${name}`,
    category: (amount: string, category: string) =>
      `${amount} on ${category} this month.`,
    categoryLast: (amount: string) => `Last month: ${amount}.`,
    saved: (total: string) => `${total} set aside this month.`,
    savedParts: (invest: string, save: string) =>
      `Invest ${invest} + Save ${save}`,
    savedTaken: (amount: string) => `${amount} was spent from them.`,
    noInvest: 'Your plan has no Invest bucket.',
    investOnTrack: (amount: string) =>
      `Yes, Invest is on track: all ${amount} is still there.`,
    investOff: (actual: string, target: string, percent: number) =>
      `Invest has ${actual} of its ${target} this month (${percent}%).`,
    fixedDue: (total: string) =>
      `${total} of fixed costs were due so far this month.`,
    fixedDueNone: 'No fixed cost was due yet this month.',
    fixedDueNote: 'PayPlan sees what is due, not what you paid.',
    billsTotal: (total: string) => `Your fixed costs are ${total} a month.`,
    billLine: (name: string, amount: string, day: number) =>
      `${name} ${amount} · on day ${day}`,
    whatIfRate: (amount: string) => `Saving ${amount} more a month:`,
    goalsSame: 'Your goal dates stay the same.',
    whatIfDate: {
      on_track: (goal: string, month: string) =>
        `Yes, ${goal} is on track for ${month}.`,
      needs: (goal: string, month: string, needed: string, now: string) =>
        `To have ${goal} by ${month} you need ${needed} a month (now ${now}).`,
      standard_rule: (rule: string) => `The ${rule} rule gets you there.`,
      custom_split: (split: string, daily: string) =>
        `A custom split of ≈ ${split} gets you there, ${daily} a day.`,
      later_date: (month: string) =>
        `No safe plan reaches that month. On your plan it is ready by ${month}.`,
    },
    emergencyFull: (amount: string) =>
      `Your emergency fund is full: ${amount}.`,
    emergency: (saved: string, target: string, percent: number) =>
      `Emergency fund: ${saved} of ${target} (${percent}%).`,
    emergencyMonths: (months: number) =>
      months === 1
        ? 'That covers 1 month of fixed costs.'
        : `That covers ${months} months of fixed costs.`,
    daysLeft: (days: number, day: string) =>
      days === 0
        ? `Your salary is due today, ${day}.`
        : days === 1
        ? `1 day until your salary on ${day}.`
        : `${days} days until your salary on ${day}.`,
    lastMonth: (month: string, spent: string, plan: string, percent: number) =>
      `In ${month} you spent ${spent} of ${plan} (${percent}%).`,
    lastMonthLeft: (amount: string) => `${amount} was left over.`,
    lastMonthOver: (amount: string) => `You went ${amount} over.`,
    lastMonthTop: (category: string, amount: string) =>
      `Biggest: ${category} ${amount}.`,
    noLastMonth: 'No month has ended yet.',
    streak: (days: number, limit: string) =>
      days === 1
        ? `1 day in a row under ${limit} a day.`
        : `${days} days in a row under ${limit} a day.`,
    streakBest: (days: number) => `Best this month: ${days} days.`,
    subscriptions: 'These look like repeat payments:',
    noSubscriptions: 'No repeat payments found yet.',
    whatIfRule: (rule: string, before: string, after: string) =>
      `On ${rule}, Spend a month would be ${before} → ${after}.`,
    needsApply: 'Nothing changes until you tap Apply in Change plan.',
    whatIfFixed: (name: string, to: string, from: string) =>
      `With ${name} at ${to} instead of ${from}:`,
    editCostLater: 'Nothing changes until you edit it from Home.',
    lateSalary: (days: number, late: string, now: string) =>
      `If your salary is ${days} days late, spend ${late} a day instead of ${now}.`,
    lateSalaryGoals: 'Your goal dates stay the same once it comes.',
    overBy: (amount: string) => `Yes: Spend is ${amount} over.`,
    overTight: (left: string, daily: string) =>
      `Not over, but tight: ${left} left, ${daily} a day.`,
    overNo: (left: string, daily: string) =>
      `No, you are within plan: ${left} left, ${daily} a day.`,
    overTaken: (amount: string, bucket: string) =>
      `${amount} was taken from ${bucket}.`,
    zeroPlan:
      'That needs a percentage plan. Yours is zero-based, so use Change plan.',
    fixedTooBig: 'That is more than your income can cover after fixed costs.',
    noCost: 'I could not find that fixed cost in your plan.',
    unknownRule: 'Try one of the rules: 50-30-20, 75-15-10, 80-20 or 6 jars.',
    style: 'Reply style',
    styles: { pro: 'Pro', buddy: 'Buddy' },
    voice: 'Speak',
    listening: 'Listening…',
    listeningHint: 'Ask a question about your plan.',
    voiceFailed: 'Voice is not available on this phone. Please type.',
    readAloud: 'Read aloud',
    templatesTitle: 'Question templates',
    templatesButton: 'Templates',
    chips: {
      wait: 'Wait',
      buy: 'Buy anyway',
      more: 'Show more',
      change: 'Change plan',
    },
    waited: 'Okay, nothing was added. Your plan stays as it is.',
    bought: (amount: string, left: string, daily: string) =>
      `Added ${amount} to Spend. ${left} left, ${daily} a day.`,
    notSaved: 'The spend could not be added. Please try again.',
  },

  /**
   * Buddy style (FR-56): casual wording for the most common answers, same
   * numbers. Anything not here uses the Pro wording in `ask`.
   */
  askBuddy: {
    afford: {
      ok: (price: string) => `Go for it! ${price} fits fine.`,
      tight: (price: string) =>
        `Hmm, ${price} is doable, but things get tight after.`,
      not_now: (price: string) =>
        `Hold on, ${price} is more than you have left to spend.`,
    },
    today: (daily: string) => `You’ve got ${daily} for today. Enjoy!`,
    week: (amount: string, days: number) =>
      days === 7
        ? `${amount} for the next 7 days. You’re good.`
        : `${amount} for the last ${days} days. Easy does it.`,
    spendLeft: (amount: string) => `${amount} still in your Spend bucket.`,
    goalDate: (goal: string, month: string) => `${goal}? Ready by ${month}!`,
    payday: (day: string) => `Salary lands on ${day}. Hang in there!`,
    refuse:
      'Ah, investments, tax and loans aren’t my thing. A registered adviser is your best bet. I can tell you what your plan leaves free each month, though!',
    unknown: 'Didn’t catch that one. Try one of these:',
    waited: 'Smart move. Nothing added.',
    bought: (amount: string, left: string, daily: string) =>
      `Done! ${amount} added. ${left} left, ${daily} a day.`,
    overNo: (left: string, daily: string) =>
      `Nope, all good: ${left} left, ${daily} a day.`,
  },

  monthEnd: {
    title: (month: string) => `Your ${month} review`,
    spentOfPlan: (spent: string, plan: string, percent: number) =>
      `${spent} of ${plan} spent (${percent}%)`,
    leftOver: (amount: string) => `${amount} left over`,
    overBy: (amount: string) => `${amount} over your Spend plan`,
    toGoals: (amount: string) => `Your plan sends ${amount} a month to goals.`,
    whereItWent: 'Where it went',
    noSpends: 'No spends were added this month.',
    other: 'Other',
    goalDates: 'Goal dates',
    tipTitle: 'One idea for next month',
    tips: {
      over: 'You went over. Watch your biggest category, or try a plan with more Spend.',
      under:
        'You spent well under plan. You could send more to your goals with Change plan.',
      onTrack: 'Right on plan. Keep it going.',
    },
    rolloverTitle: 'Where should the leftover go?',
    toSave: 'Save (recommended)',
    toNextSpend: 'Next month’s Spend',
    toGoal: (amount: string, goal: string) =>
      `${amount} will be added to ${goal}.`,
    toSaveOnly: (amount: string) => `${amount} goes to Save.`,
    savedAfterConfirm: (amount: string, goal: string) =>
      `${amount} goes to ${goal} once you confirm it was set aside.`,
    confirmSetAside: (amount: string, goal: string) =>
      `I set aside ${amount} externally for ${goal}`,
    confirmHint:
      'PayPlan only tracks progress — check this only if you moved this amount in your own bank/UPI app. Otherwise Save rollover closes without changing recorded goal savings.',
    overTargetNote: (amount: string, goal: string) =>
      `${amount} is more than ${goal}'s remaining target. Close without confirming here and record up to the target from Goal details.`,
    toNext: (amount: string) => `Next month’s Spend grows by ${amount}.`,
    nothingToRoll: 'Nothing is left over, so nothing rolls over.',
    close: 'Close the month',
    share: 'Share a card (no amounts)',
    shareReport: 'Monthly report (PDF)',
    shareVia: 'Share with',
    shareFailed: 'That could not be shared. Please try again.',
    cardTitle: (month: string) => `My ${month} with PayPlan`,
    cardLine: 'of my spending plan used',
    cardGoal: (goal: string, when: string) => `${goal}: ${when}`,
    cardFooter: 'PayPlan · plan your salary',
    report: {
      title: (month: string) => `PayPlan report · ${month}`,
      dates: (from: string, to: string) => `${from} to ${to}`,
      summary: 'Summary',
      spendPlan: 'Spend plan',
      spent: 'Spent',
      left: 'Left over',
      over: 'Over the plan by',
      percent: 'Spend plan used',
      toGoals: 'To goals each month',
      footer:
        'Made on your phone by PayPlan. It shows your amounts: share it only with people you trust.',
    },
    shareText: (month: string, percent: number) =>
      `My ${month} with PayPlan: I spent ${percent}% of my spending plan.`,
    goalsRecorded: (recorded: string, planned: string, missed: string) =>
      `Recorded toward goals this cycle: ${recorded} of ${planned} planned (${missed} missed)`,
    goalsRecordedExact: (recorded: string, planned: string) =>
      `Recorded toward goals this cycle: ${recorded} of ${planned} planned`,
    historyQualifiedSalary:
      'Used the salary confirmed for this cycle; fixed costs use your current saved list because past bill edits are not stored separately.',
    historyQualifiedCurrent:
      'Past income and fixed-cost history is not stored per cycle, so plan amounts use your current income and fixed-cost settings.',
    alreadyClosed: 'This month is already closed.',
    none: 'No month has ended yet.',
    failed: 'The review could not be worked out. Please try again.',
    notSaved: 'The month could not be closed. Please try again.',
    reviewReady: (month: string) => `Your ${month} review is ready`,
    openReview: 'See the review',
  },

  calendar: {
    title: 'Bills and paydays',
    streak: (days: number) =>
      `Logging streak this cycle · ${days} ${days === 1 ? 'day' : 'days'}`,
    previous: 'Previous month',
    next: 'Next month',
    payday: 'Payday',
    bill: 'Bill due',
    nextUp: (label: string, date: string, amount: string, kindLabel: string) =>
      `Next: ${label} · ${amount} (${date} · ${kindLabel})`,
    dueStatusNote: 'Scheduled due dates — mark paid when you settle a bill.',
    empty: 'No bills or paydays scheduled this month.',
  },
  home: {
    hello: 'Hello',
    helloName: (name: string) => `Hello, ${name}`,
    profile: 'Profile',
    askNamePrompt: 'Add your name',
    profileTitle: 'Your profile',
    nameLabel: 'Your name',
    namePlaceholder: 'Enter your name',
    saveName: 'Save name',
    ageLabel: 'Age band',
    occupationLabel: 'Occupation',
    notSet: 'Not set',
    dashboard: 'Home',
    planTab: 'Plan',
    goalsTab: 'Goals',
    buckets: 'Your buckets',
    activity: 'Activity',
    affordCheck: 'Afford check',
    safeToday: 'Safe to spend today',
    spendLeft: (left: string, total: string) =>
      `${left} left of ${total} to spend`,
    daysLeft: (days: number) => `${days} days left`,
    addSpend: 'Add a spend',
    addByVoice: 'Add by voice',
    listening: 'Listening… say it like “Spent 200 on tea”',
    voiceSheetTitle: 'Listening…',
    voiceSpeakNow: 'Speak now…',
    voiceDone: 'Use what I said',
    voiceMissed: 'Didn’t catch that. Try again, or add it by typing.',
    voiceAuto: 'Auto',
    voiceExample:
      'Try “Spent 200 on tea”, “ചായയ്ക്ക് 30 രൂപ”, or “चाय 30 रुपये”.',
    voiceErrors: {
      language:
        'Your phone could not recognise the language. Check speech settings or type the spend.',
      permission_denied:
        'Microphone access is off for PayPlan. Allow microphone permission to speak.',
      no_speech: 'Didn’t catch that. Try again, or add it by typing.',
      network:
        'Voice needs an internet connection or an offline speech pack in phone Settings.',
      unavailable:
        'Voice recognition is not ready right now. Please type instead.',
    },
    voiceOpenSettings: 'Open phone settings',
    voiceCheck: 'Check what we heard, then tap Add.',
    addSpendHint: 'Paid in cash or anywhere else? Add it here.',
    amount: 'Amount',
    whatFor: 'What for (optional)',
    add: 'Add spend',
    fromBucket: 'From',
    paymentMethod: 'Paid with',
    paymentMethods: {
      cash: 'Cash',
      upi: 'UPI',
      credit_card: 'Credit card',
    },
    estimatedLabel: 'Estimated from your plan',
    overspentBanner: (amount: string) =>
      `Monthly Spend is overspent by ${amount} — safe to spend is ₹0.`,
    availableMoney: {
      cta: 'Update available money',
      onboardingOffer: 'Check available money (optional)',
      onboardingNote:
        'Mid-month or know your bank & cash balance? Check what is safely left after unpaid bills and savings, or skip to use plan estimates.',
      title: 'Update available money',
      subtitle:
        'User-reported snapshot (never live-verified). PayPlan never moves money.',
      balanceLabel: 'Available balance right now (₹)',
      balanceHint:
        'Enter 0 if you checked and have ₹0 available. Tap Skip to stay in Estimated mode.',
      scopeLabel: 'What this balance covers',
      scopes: {
        bank_plus_cash: 'Bank + cash',
        bank_only: 'Bank only',
        cash_only: 'Cash only',
      },
      incomeLabel: 'Cycle salary / income receipt',
      incomeStates: {
        received: 'Already in this balance',
        partial: 'Part 1 in (rest coming)',
        unreceived: 'Not received yet',
      },
      billsLabel: 'Fixed costs due this cycle',
      billsHint:
        'Select bills still unpaid out of this balance so they stay protected.',
      unpaidLabel: 'Unpaid bills inside this balance (₹)',
      periodicLabel: 'Periodic bill reserves held here (₹, optional)',
      savedInScopeLabel: 'Prior goal savings inside this balance (₹, optional)',
      goalCommitLabel: 'Protect this cycle’s remaining goal saving?',
      goalCommitIncluded: 'Yes, include saving commitment',
      goalCommitOutside: 'Already set aside outside',
      goalCommitAmountLabel: 'Remaining saving commitment (₹)',
      previewTitle: 'Before → after safe to spend',
      previewEstimated: (daily: string, left: string) =>
        `Plan estimate: ${daily}/day (${left} left)`,
      previewFunded: (daily: string, left: string) =>
        `With reported funds: ${daily}/day (${left} left)`,
      apply: 'Apply balance check',
      skip: 'Skip (use estimate)',
      clear: 'Switch back to estimated',
      invalidBalance: 'Enter a valid rupee amount (0 or more).',
      saveFailed: 'Could not save this balance check. Please try again.',
      provenance: (balance: string, scope: string, date: string) =>
        `Based on your ${balance} check (${scope} · ${date}) — user-reported`,
      cappedByFunded: (cap: string) =>
        `Limited by available funds (${cap} left after bills & savings)`,
      cappedByBudget: (budget: string) =>
        `Limited by monthly Spend budget (${budget} left)`,
      extraCushion: (cushion: string) =>
        `${cushion} extra cash cushion in your account stays unallocated`,
      staleAge: (days: number) =>
        `Balance check is ${days} days old — update to keep daily limits accurate.`,
      staleSms: (count: number) =>
        `${count} unconfirmed bank SMS waiting — confirm so your balance check stays accurate.`,
      unreceivedWarning:
        'Salary not received yet — expected future pay is not counted as cash on hand.',
      unpaidBillsTitle: (count: number, total: string) =>
        `${count} unpaid bill(s) protected (${total})`,
      markBillPaid: 'Mark paid',
      alreadyInSnapshotToggle: 'Already spent before my last balance check',
    },
    category: 'Category',
    categories: {
      food: 'Food',
      travel: 'Travel',
      shopping: 'Shopping',
      bills: 'Bills',
      health: 'Health',
      other: 'Other',
    },
    notSaved: 'This spend could not be saved. Please try again.',
    salaryEarly: (date: string) =>
      `Your next salary is due on ${date}. Has it come already?`,
    salaryLate: (date: string) =>
      `Salary not seen yet (due ${date}). This month keeps running until it comes.`,
    startMonth: 'Salary has come: start the new month',
    startFailed: 'The new month could not be started. Please try again.',
    adjustSalary: 'Adjust this month’s salary',
    salaryConfirmTitle: 'Confirm this month’s salary',
    salaryConfirmSubtitle: (expected: string) =>
      `Usual salary: ${expected} (stays unchanged)`,
    salaryActualLabel: 'Amount received (₹)',
    salaryApply: 'Start month',
    salaryUpdate: 'Update this month',
    salaryExactNote: (toPlan: string) =>
      `Matches your usual salary. ${toPlan} is split by your plan.`,
    salaryLowerTitle: (shortBy: string) =>
      `${shortBy} less than your usual salary`,
    salaryLowerNote: (actual: string, toPlan: string) =>
      `If your salary came in two parts, wait for the rest. Or start now with ${actual} (${toPlan} to plan). Your usual salary stays unchanged.`,
    salaryWaitRest: (shortBy: string) => `Wait for the rest (${shortBy} left)`,
    salaryStartPart: 'Start with what came',
    salaryExtraTitle: (extra: string) =>
      `${extra} extra above your usual salary`,
    salaryExtraPrompt: 'Where should the extra money go?',
    salaryBonusChoices: {
      goals: 'Goals (Save)',
      spend: 'Spend',
      ignore: 'Ignore',
    },
    salarySpendRow: (amount: string, daily: string) =>
      `Spend allocation: ${amount} (${daily} a day)`,
    salaryInvestRow: (amount: string) => `Invest allocation: ${amount}`,
    salarySaveRow: (amount: string) => `Save allocation: ${amount}`,
    salaryGoalsTotal: (amount: string) => `To goals (Invest + Save): ${amount}`,
    salaryIgnoreNote: (extra: string) =>
      `${extra} stays unallocated outside your monthly plan.`,
    salaryShortfallTitle: (gap: string) => `Short by ${gap} for fixed costs`,
    salaryShortfallBody: (actual: string, fixed: string, gap: string) =>
      `This month's income (${actual}) is ${gap} below your ${fixed} fixed costs. PayPlan never moves money and does not mark fixed costs as paid — cover the ${gap} gap from your own savings outside this salary, lower a cost, or update income.`,
    salaryShortfallRunning: (gap: string) =>
      `Fixed costs are ${gap} above this month's income. Cover ${gap} from your own savings outside PayPlan — PayPlan never moves money.`,
    salaryEditFixed: 'Edit fixed costs',
    salaryEditIncome: 'Update income',
    salaryUseSavings: 'Use your own savings',
    salarySavingsNote:
      'Runs this month at ₹0 a day while you cover the gap from your own savings.',
    remove: 'Remove',
    removeLabel: (what: string, amount: string) => `Remove ${what}, ${amount}`,
    verdict: {
      ok: 'Fits your plan.',
      tight: 'Tight: today’s safe amount drops below your comfort level.',
      not_now: 'More than what’s left to spend this month.',
    },
    dailyChange: (before: string, after: string) =>
      `Safe to spend today: ${before} → ${after}`,
    recent: 'Recent spends',
    noSpends: 'No spends yet. Add one to see how your day changes.',
    cashWalletTitle: 'Cash wallet',
    cashWalletLeft: (left: string) => `${left} cash left in hand`,
    cashWalletSummary: (atm: string, spent: string) =>
      `${atm} from ATM · ${spent} spent in cash`,
    cashWalletSpend: '+ Cash spend',
    yourPlan: 'Your plan',
    yourGoals: 'Your goals',
    settings: 'Settings',
    failed: 'Your plan could not be loaded. Please try again.',
    retry: 'Try again',
    finishSetup: 'Finish setup',
    setupItems: {
      about_you: 'Tell us about you',
      goals: 'Add a goal',
    },
  },
  dataUnavailable: {
    title: "PayPlan can't open your data on this phone",
    body: 'Your data is locked on this phone and could not be opened just now. Nothing was sent anywhere, and nothing was deleted.',
    retry: 'Try again',
  },

  localData: {
    excel: 'Export Excel workbook',
    excelHint:
      'Excel groups your records into six formatted tabs. CSV keeps everything in one plain table.',
    title: 'Your data',
    export: 'Export CSV',
    privacy:
      'This unencrypted file contains all logged expenses, income sources, fixed costs, goals, the current cycle and recent Scan & Pay records. Choose a trusted destination.',
    share: 'Choose destination',
    erase: 'Erase data on this phone',
    warning:
      'This permanently deletes your local plan, expenses, saved receipt photos, reminders and settings. Copies you shared, original gallery photos and any online account remain. This cannot be undone.',
    confirmErase: 'Erase permanently',
    exportFailed: 'Could not open the share sheet. Please try again.',
    exportIncomplete:
      'This export could not load all saved records, so sharing was stopped to avoid an incomplete file.',
    eraseFailed:
      'Some data may remain. Retry erasing before using the app again.',
  },
  settings: {
    title: 'Settings',
    open: 'Settings',
    appearance: 'Appearance',
    themes: {
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    language: 'Language',
    font: 'Font',
    setupSection: 'Plan & onboarding setup',
    setupBody: 'Income, fixed costs, goals, floor & font',
    setupSubtitle: 'Update what you entered during onboarding in one place.',
    planSection: 'Your plan',
    incomes: 'Income',
    incomesBody: 'Add, edit or remove your salary and other income.',
    fixedCosts: 'Fixed costs',
    fixedCostsBody: 'Add or edit rent, EMIs and monthly bills.',
    goals: 'Goal',
    goalsBody:
      'Set or change your goal and emergency fund (1 goal + emergency fund in v1).',
    dailyFloor: 'Daily spend comfort floor',
    dailyFloorBody: (amount: string) =>
      `${amount} a day — suggestions will not go below this.`,
    dailyFloorHint:
      'PayPlan avoids suggesting splits that leave your daily spend below this floor.',
    dailyFloorInput: 'Minimum spend per day',
    dailyFloorReset: 'Use default (₹200)',
    dailyFloorSave: 'Save floor',
    dailyFloorInvalid: 'Enter 0 or a valid rupee amount.',
    securitySection: 'Privacy & security',
    appLock: 'App lock',
    appLockBody:
      'Ask for your fingerprint, face or phone PIN when PayPlan opens.',
    appLockPrivacyNote:
      'Also blocks screenshots and Recent Apps previews automatically while App lock is on.',
    noScreenLock: 'Set a screen lock on your phone first.',
    needsScreenLockBody:
      "App lock uses your phone's own fingerprint, face or PIN. Set a screen lock in your phone's settings, then come back and turn on App lock.",
    openSecuritySettings: 'Open settings',
    notNow: 'Not now',
    confirmTitle: "Confirm it's you",
  },

  alerts: {
    title: 'Alerts',
    settingsRow: 'Alerts',
    settingsRowBody:
      'Spend limits, pay day, bills, weekly summary and quiet hours.',
    intro: 'Alerts are worked out on this phone. Nothing is sent to a server.',
    limits: 'Spend 80% and 100% used',
    limitsBody:
      'Once each a month, when Spend reaches 80% and when it is used up.',
    salary: 'Pay day',
    salaryRowBody: 'At 8 PM on pay day, if no salary has been seen yet.',
    bills: 'Bills due',
    billsBody: 'At 9 AM the day before a monthly fixed cost is due.',
    weekly: 'Weekly summary',
    weeklyRowBody: 'Sunday at 7 PM: what you spent this week and what is left.',
    quiet: 'Quiet hours',
    quietBody:
      'No alerts in these hours. Any that fall due wait until they end.',
    from: 'From',
    to: 'Until',
    earlier: 'half an hour earlier',
    later: 'half an hour later',
    am: 'AM',
    pm: 'PM',
    notAllowed: 'Notifications are off for PayPlan, so no alerts can show.',
    allow: 'Allow notifications',
    limit80Title: 'Spend is 80% used',
    limit80Body: (left: string, daily: string) =>
      `${left} left this month, ${daily} a day.`,
    limit100Title: 'Spend is used up',
    limit100Body:
      "This month's Spend is used up. Open PayPlan to see your plan.",
    salaryTitle: 'Pay day today',
    salaryBody:
      'No salary seen yet. When it comes in, open PayPlan to start the new month.',
    billTitle: (name: string) => `${name} is due tomorrow`,
    billBody: (amount: string, day: string) => `${amount} due on ${day}.`,
    weeklyTitle: 'Your week',
    weeklyBody: (spent: string, left: string, daily: string) =>
      `You spent ${spent} this week. ${left} left, ${daily} a day.`,
    smsUnsortedTitle: 'Unsorted bank SMS waiting',
    smsUnsortedBody:
      'You have bank SMS waiting to sort or enter by hand so nothing is missed.',
    lowFundedTitle: 'Available cash is tight for bills',
    lowFundedBody: (unpaid: string) =>
      `Reported available money does not cover all ${unpaid} of protected bills and savings.`,
  },

  sms: {
    importTitle: 'Import previous SMS',
    importHint:
      'Choose how far back to scan this phone’s inbox. Only bank transactions you confirm go to review.',
    historyDays: (n: number) => n + ' days',
    scanMessages: 'Scan SMS',
    scanAgain: 'Scan again',
    scanningHistory: 'Scanning messages on this phone…',
    importingHistory: 'Checking for duplicates and adding to review…',
    scanSummary: (scanned: number, found: number) =>
      'Scanned ' + scanned + ' · New transactions ' + found,
    scanSkipped: (duplicates: number, ignored: number, other: number) =>
      'Duplicates ' +
      duplicates +
      ' · Ignored ' +
      ignored +
      ' · Other SMS ' +
      other,
    historySkippedHint:
      'Ignored bank alerts include unreadable messages, excluded accounts and payment adjustments. Already recorded transactions count as duplicates.',
    historyConfirmHint:
      'Select transactions to review. Nothing is added to spending until you sort it. Older spends keep their original dates.',
    historyAtm: (amount: string) => amount + ' ATM withdrawal',
    chooseHistory: (n: number) => 'Select first ' + n,
    clearHistorySelection: 'Clear selection',
    historyLimit: 'Import up to 200 at a time. Scan again for the rest.',
    historyMore: 'Show more transactions',
    confirmHistory: (n: number) => 'Confirm import (' + n + ')',
    importedHistory: (n: number) =>
      n === 0
        ? 'No new transactions to add. Scan again to refresh.'
        : 'Added to Bank SMS for review · ' + n,
    reviewHistory: 'Review bank SMS',
    historyError:
      'Could not read the inbox. Check SMS permission and scan again.',
    setupTitle: 'Track spends from bank SMS',
    setupBody:
      'PayPlan can read the transaction SMS your bank sends, on this phone, to add each spend to your plan.',
    points: [
      'Only SMS from banks and UPI apps are read. OTPs, personal and promotional messages are skipped.',
      'From each bank SMS we keep only the amount, the shop or person, the date and the last 4 digits of the account.',
      'SMS text never leaves your phone. It is not uploaded, backed up or shared.',
      'Nothing enters your plan without your tap. You can say “Don’t track” for any spend.',
      'You can turn this off any time in Settings.',
    ],
    allow: 'Allow SMS tracking',
    notNow: 'Not now',
    denied:
      'Android did not allow PayPlan to read SMS. You can allow it in the phone’s settings, or keep adding spends by hand.',
    openPhoneSettings: 'Open phone settings',
    homeCardBody: 'Add spends with one tap instead of typing them.',
    setUp: 'Set up',
    toSort: (n: number) =>
      n === 1 ? '1 bank SMS to sort' : `${n} bank SMS to sort`,
    sortNow: 'Sort now',
    reviewTitle: 'Bank SMS',
    empty: 'Nothing to sort. New bank SMS will show here.',
    debitAt: (amount: string, who: string) => `${amount} at ${who}`,
    debit: (amount: string) => `${amount} spent`,
    creditFrom: (amount: string, who: string) =>
      `${amount} received from ${who}`,
    credit: (amount: string) => `${amount} received`,
    refund: (amount: string) => `${amount} refund`,
    reversal: (amount: string) => `${amount} payment reversed`,
    failed: (amount: string) => `${amount} payment failed`,
    account: (last4: string) => `A/c ··${last4}`,
    creditCardTag: 'Credit card · counts on swipe date',
    atmTag: 'ATM withdrawal · moves to Cash wallet',
    moveToWallet: 'Move to Cash wallet',
    whichBucket: 'Which bucket is this from?',
    dontTrack: 'Don’t track',
    neverTrack: (who: string) => `Never track ${who}`,
    neverCount: (who: string) => `Never count money from ${who}`,
    addedTo: (bucket: string, day: string) => `Added to ${bucket} · ${day}`,
    countsIn: (month: string) =>
      `It counts in ${month}, so this month's numbers don't change.`,
    olderTitle: (n: number, month: string) =>
      n === 1
        ? `1 SMS is from before your plan started on ${month}.`
        : `${n} SMS are from before your plan started on ${month}.`,
    olderBody: 'They can’t change this month’s plan.',
    skipOlder: 'Don’t track them',
    whatIsIt: 'What is it? Nothing changes until you choose.',
    incomeFrom: (name: string) => `Income: ${name}`,
    notInPlan: 'Not part of my plan',
    later: 'Ask me later',
    waitingTag: 'Waiting',
    putBack: (bucket: string) => `Put it back in ${bucket}`,
    removeSpend: (bucket: string) => `Remove the spend from ${bucket}`,
    keepSpend: 'Keep the spend',
    salaryIn: 'Your salary is in. Start the new month?',
    answeredTitle: 'Recently sorted',
    answers: {
      tracked: (bucket: string) => `Added to ${bucket}`,
      wallet: 'Moved to Cash wallet',
      ignored: 'Not tracked',
      income: 'Income',
      not_in_plan: 'Not part of my plan',
      done: 'Applied',
    },
    undo: 'Undo',
    notSaved: 'That could not be saved. Please try again.',
    unsortedTitle: 'Unsorted',
    unsortedItemTitle: 'Bank SMS could not be read',
    unsortedDismiss: 'Done',
    unsorted: (n: number) =>
      n === 1
        ? '1 bank SMS could not be read. Add that spend by hand.'
        : `${n} bank SMS could not be read. Add those spends by hand.`,
    settingsRow: 'Bank SMS tracking',
    on: 'On',
    off: 'Off',
    onBody: 'New bank SMS ask which bucket they belong to.',
    offBody: 'Bank SMS are not read. Add spends by hand on Home.',
    noPermission:
      'Tracking is on in PayPlan, but Android does not allow reading SMS.',
    turnOn: 'Turn on',
    turnOff: 'Turn off',
    accountsTitle: 'Accounts',
    accountsHint: 'Only SMS from the accounts you tick are read.',
    noAccounts: 'Your accounts appear here after the first bank SMS.',
    rulesTitle: 'Always ignored',
    noRules: 'No one yet. Tick “Always for …” when you say Don’t track.',
    removeRule: (who: string) => `Stop ignoring ${who}`,
    privacy: 'SMS text never leaves your phone.',
  },
  scanPay: {
    open: 'Scan & Pay',
    title: 'Scan & Pay',
    intro:
      'Scan a shop’s UPI QR, see what it does to your plan, then pay in your own UPI app.',
    safety:
      'PayPlan never sees your UPI PIN and never moves money. You pay in your UPI app.',
    scan: 'Scan a UPI QR',
    fromGallery: 'Choose QR from gallery',
    upiId: (id: string) => `UPI ID: ${id}`,
    copyUpiId: 'Copy UPI ID',
    copiedUpiId: 'UPI ID copied',
    directFallback:
      'If your UPI app declined this link for security reasons, copy the UPI ID and pay directly inside GPay, PhonePe, or Paytm, then return here to confirm.',
    openSettings: 'Open phone settings',
    problems: {
      not_upi: 'This QR is not a UPI payment code. Try the shop’s UPI QR.',
      no_qr:
        'No QR code was found in that image. Pick a photo or screenshot with a UPI QR.',
      camera_denied:
        'Camera access is off for PayPlan. Allow camera permission to scan a UPI QR.',
      no_scanner:
        'The camera scanner could not open on this phone. Close other camera apps and try again.',
      no_upi_app:
        'No UPI app was found on this phone. Install GPay, PhonePe, Paytm or your bank’s app to pay.',
      amount: 'Enter an amount in rupees, like 540.',
      not_saved: 'This payment could not be saved. Please try again.',
    },
    payTo: (name: string) => `Pay ${name}`,
    unnamed: 'UPI payment',
    amount: 'Amount',
    amountFixed: 'The QR sets this amount.',
    fromBucket: 'From which bucket?',
    spendChange: (before: string, after: string) =>
      `Spend left: ${before} → ${after}`,
    notFromSpend: (bucket: string) =>
      `Paid from ${bucket}: today’s safe-to-spend stays the same.`,
    pay: (amount: string) => `Pay ${amount} with UPI app`,
    payNoAmount: 'Pay with UPI app',
    chooser: 'Pay with',
    opening: 'Finish the payment in your UPI app, then come back here.',
    didYouPay: (amount: string, name: string) =>
      `Did your ${amount} payment to ${name} go through?`,
    appSaid: {
      success: 'Your UPI app says it went through.',
      failure: 'Your UPI app says it failed.',
      submitted: 'Your UPI app says it is still processing.',
      unknown: 'Your UPI app did not say.',
      no_app: 'Your UPI app did not open.',
    },
    yesPaid: 'Yes, I paid',
    notPaid: 'No, it didn’t go through',
    added: (amount: string, bucket: string) => `${amount} added to ${bucket}.`,
    waitingSms: 'It will be confirmed when your bank SMS arrives.',
    smsOff:
      'Turn on bank SMS tracking in Settings to have payments confirmed automatically.',
    matched: 'Confirmed by your bank SMS.',
    done: 'Done',
    scanAnother: 'Scan another',
    recent: 'Recent payments',
    noRecent: 'Payments you make with Scan & Pay show here.',
    status: {
      opened: 'Did you pay?',
      pending: 'Waiting for bank SMS',
      matched: 'Confirmed by SMS',
      cancelled: 'Not paid',
    },
    upgradeTitle: 'Scan & Pay is part of PayPlan Plus',
    upgradeBody:
      'Scan a QR, check it against your plan, then pay in your own UPI app. Your free plan keeps everything else.',
  },
  receipts: {
    scan: 'Scan bill',
    recognition: {
      partial:
        'Some fields were read. Check them and fill in any missing details.',
      ocrUnavailable:
        'Text recognition is unavailable. Connect once to download the model, then retry.',
      labelUnavailable:
        'The product model is unavailable. Try again after the initial download.',
      noText:
        'No readable text or confident product match. Try a closer photo in good light.',
      unstructured:
        'Text was detected, but the bill layout or product was unclear. Try cropping the bill or enter details manually.',
      product:
        'Check the suggested product and category. Add the price manually.',
      receipt:
        'Check the suggested bill details against the photo before saving.',
    },
    scanInfo:
      'Use the scanner to crop a bill, or take a product photo below. First use may need a model download.',
    billDate: 'Bill date (YYYY-MM-DD)',
    barcode: 'Product barcode',
    tax: 'Tax or charge',
    quantity: 'Quantity',
    unit: 'Unit price (₹)',
    lineTotal: 'Line total (₹)',
    removeLine: 'Remove row',
    addItem: 'Add item',
    addTax: 'Add tax',
    manual: 'Enter the details manually. Recognition may be unavailable.',
    review: 'Check the suggestions against the photo before saving.',
    mismatch: 'Totals disagree. Verify the amount against the original bill.',
    upiFound: 'UPI code detected. No payment will be made.',
    open: 'Bills & receipts',
    title: 'Bills & receipts',
    intro:
      'Keep warranty bills and receipts compressed on this phone so you can find them quickly whenever needed.',
    searchPlaceholder: 'Search by item, shop, category or note',
    captureCamera: 'Take bill photo',
    pickGallery: 'Pick from gallery',
    empty:
      'No receipts saved yet. Capture a bill or pick one from your gallery.',
    noMatches: 'No saved receipts match that search.',
    attachHint: 'Attach bill',
    linkedToSpend: 'Linked to spend',
    warrantyLabel: (date: string) => `Warranty until ${date}`,
    sizeKb: (kb: number) => `${kb} KB`,
    formTitle: 'Save bill details',
    itemTitle: 'Bill title (e.g. Mixer warranty)',
    merchant: 'Shop or merchant (optional)',
    amount: 'Amount in ₹ (optional)',
    warranty: 'Warranty until (YYYY-MM-DD, optional)',
    note: 'Note (optional)',
    save: 'Save receipt',
    share: 'Share photo',
    deleteReceipt: 'Delete receipt',
    deleteConfirm: 'Delete this bill photo from this phone?',
    deleteYes: 'Delete',
    deleteCancel: 'Keep',
    problems: {
      cameraDenied:
        'Camera permission was denied. Turn on Camera access or pick a photo from your gallery.',
      unavailable: 'Could not open camera or read the selected photo.',
      titleRequired: 'Add a short title for this bill.',
      invalidDetails:
        'Check the date, barcode, row names, quantities and prices.',
      scanUnavailable: 'Scanner unavailable. Use the camera or gallery below.',
      invalidWarranty: 'Enter warranty date as YYYY-MM-DD.',
      invalidAmount: 'Enter a valid amount in rupees.',
      deleteFailed: 'Could not confirm removal of the receipt and its photo.',
      shareFailed: 'Could not share the photo.',
      saveFailed: 'Could not save this receipt right now.',
    },
    upgradeTitle: 'Bill & receipt storage is part of PayPlan Plus',
    upgradeBody:
      'Store compressed warranty bills and search receipts anytime. Your free plan keeps everything else.',
  },
  insights: {
    open: 'Insights & forecast',
    title: 'Insights & forecast',
    intro:
      'See how this month compares to last month, spot repeated charges, and project your goal savings.',
    loading: 'Crunching your numbers…',
    loadError: 'Could not load insights right now.',
    retry: 'Try again',
    summaryTitle: 'Spent this month',
    previousSpent: (amount: string) => `Last month: ${amount}`,
    deltaSame: 'Same spending as last month',
    deltaUp: (diff: string, pct: number) =>
      `${diff} more than last month (+${pct}%)`,
    deltaDown: (diff: string, pct: number) =>
      `${diff} less than last month (−${pct}%)`,
    savingsRate: (pct: number) =>
      `Setting aside ${pct}% of monthly income for goals`,
    currentPartialNote: (start: string, end: string) => `${start} – ${end}`,
    noPrevCycleNote: 'First tracked cycle',
    forecastRange: (from: string, to: string) => `${from} – ${to}`,
    categoriesTitle: 'By category',
    noCategories: 'Add a spend to see category trends.',
    recurringTitle: 'Recurring & subscriptions',
    noRecurring:
      'No repeated bills or subscriptions spotted across recent spends.',
    recurringDetail: (count: number, lastOn: string) =>
      `${count} payments · last on ${lastOn}`,
    planned:
      'Bars show cumulative savings at your planned monthly contribution.',
    scenario:
      'If you repeat last cycle’s logged spending, any unused spending budget goes to savings. Overspending reduces savings to a minimum of zero.',
    pace: (amount: string) => 'At last cycle’s pace · ' + amount,
    previous: (amount: string) => 'Previous cycle · ' + amount,
    forecastTitle: '6-month savings forecast',
    projectedGoals: 'Projected goal dates',
    goalReached: (name: string) => `${name}: already reached`,
    goalReady: (name: string, date: string) => `${name}: ready by ${date}`,
    goalUnreachable: (name: string) =>
      `${name}: not reachable at current savings rate`,
    upgradeTitle: 'Insights & forecasting are part of PayPlan Plus',
    upgradeBody:
      'Track category changes, spot recurring subscriptions, and forecast your next 6 months of savings. Your free plan keeps everything else.',
  },
  lock: {
    title: 'PayPlan is locked',
    unlock: 'Unlock',
    promptTitle: 'Unlock PayPlan',
  },

  emergency: {
    name: 'Emergency fund',
    title: 'Start with an emergency fund?',
    body: (amount: string) =>
      `Three months of your fixed costs is ${amount}. It keeps a lost job or a hospital bill from becoming a loan.`,
    add: 'Add emergency fund',
    notNow: 'Not now',
  },

  problems: {
    NameMissing: 'Add a name.',
    AmountNotPositive: 'Enter an amount above ₹0.',
    AmountTooLarge: 'That amount is too large.',
    PayDayOutOfRange: 'Pick a day from 1 to 31.',
    PayDayMissing: 'Add the day it usually arrives.',
    MinimumNegative: 'The lowest month can’t be below ₹0.',
    MinimumAboveEstimate:
      'The lowest month can’t be more than the usual amount.',
    MinimumOnMonthlyIncome: 'Only irregular income has a lowest month.',
    DueDayOutOfRange: 'Pick a day from 1 to 31.',
    RepeatNotSupported: 'Pick how often it repeats.',
    SavedNegative: 'Saved so far can’t be below ₹0.',
    SavedAboveTarget: 'Saved so far is more than the target.',
    GoalArchived: 'This goal is archived and cannot be edited.',
    TargetMonthInvalid: 'Pick a month from next month onward.',
    AmountInvalid: 'Enter an amount in rupees, like 12000.',
  },

  goalLedger: {
    openButton: 'Record savings & history',
    title: 'Recorded goal savings',
    instruction:
      'PayPlan never moves or holds money. Set aside or transfer this money in your own bank/UPI app first, then record it here.',
    cycleRecorded: (net: string, inAmt: string, outAmt: string) =>
      `Recorded this cycle: ${net} (+${inAmt} saved / -${outAmt} withdrawn)`,
    noCycleActivity: 'No savings or withdrawals recorded this cycle yet.',
    recordTab: 'Record savings',
    withdrawTab: 'Withdraw',
    amountLabel: 'Amount',
    noteLabel: 'Note (optional)',
    recordButton: 'Record savings',
    withdrawButton: 'Record withdrawal',
    historyTitle: 'Ledger history',
    noHistory: 'No recorded savings, withdrawals, or rollovers yet.',
    duplicateIgnored:
      'This entry was already recorded — your balance was not changed twice.',
    migratedDateUnknown: 'Opening balance at upgrade (original date unknown)',
    undo: 'Undo',
    reversed: 'Reversed',
    entryLine: (typeLabel: string, amount: string, balanceAfter: string) =>
      `${typeLabel}: ${amount} → Balance ${balanceAfter}`,
    types: {
      opening: 'Opening balance',
      contribution: 'Saved',
      withdrawal: 'Withdrawn',
      correction: 'Correction',
      rollover: 'Month-end rollover',
    },
    problems: {
      AmountNotPositive: 'Enter an amount above ₹0.',
      AmountTooLarge: 'That amount is larger than PayPlan supports.',
      NoteTooLong: 'Keep the note under 160 characters.',
      GoalNotFound: 'That goal could not be found.',
      GoalArchived: 'Archived goals are read-only.',
      SavedAboveTarget:
        'That would push saved funds above your target. Raise the target or record a smaller amount.',
      InsufficientSaved:
        'Not enough recorded savings for that withdrawal. Balance cannot go below ₹0.',
      EntryNotFound: 'That history entry could not be found.',
      AlreadyReversed: 'That entry has already been reversed.',
      IdempotencyConflict:
        'Duplicate request key conflicted with an existing entry.',
      AmountInvalid: 'Enter a valid rupee amount, like 1000.',
    },
  },

  mint: {
    welcome: {
      badge: 'Plan smarter. Spend better.',
      headline: 'Give every rupee a plan.',
      subhead:
        'Know what is safe to spend, stay on top of bills and make your goals real.',
      point1Title: 'Plan before you spend',
      point1Sub: 'Fixed costs first, then a rule',
      point2Title: 'Track with confidence',
      point2Sub: 'Your SMS stays on your phone',
      point3Title: 'Reach your goals',
      point3Sub: 'See a realistic ready-by date',
      getStarted: 'Get started',
      haveAccount: 'I already have an account',
    },
    permissions: {
      title: 'Make it work for you',
      subtitle: 'You can change these permissions later.',
      smsTitle: 'Bank SMS tracking',
      smsDetail: 'Optional · processed on this phone',
      billsTitle: 'Bill reminders',
      billsDetail: 'Get notified before due dates',
      lockTitle: 'App lock',
      lockDetail: 'Use device fingerprint, face or PIN',
      callout: 'Manual and voice entry still work if SMS access is off.',
      next: 'Continue',
    },
    ruleSetup: {
      title: 'Give your money a job',
      subtitle: 'Recommended for your profile.',
      recommended: 'Recommended',
      perDaySafe: (daily: string) => `${daily}/day safe to spend`,
      useRule: 'Use this rule',
      compareAll: 'Compare all rules',
    },
    activity: {
      title: 'Activity',
      filters: {
        all: 'All',
        spend: 'Spend',
        income: 'Income',
        unsorted: 'Unsorted',
        ignored: 'Ignored',
      },
      noneCycle: 'No current-cycle expenses',
      noneDetail: 'Start by adding a spend.',
      unsortedTitle: 'Unsorted SMS',
      unsortedDetail: (n: number) => `${n} items to review`,
      previousSection: 'Previous cycle & fixed costs',
      addExpense: '+ Add expense',
      reviewSms: 'Review SMS',
    },
    transaction: {
      manual: 'Recorded manually',
      sms: 'Recorded from bank SMS',
      scan: 'Confirmed via Scan & Pay',
      category: 'Category',
      bucket: 'Bucket',
      status: 'Status',
      recorded: 'Recorded',
      date: 'Date',
      method: 'Payment method',
      source: 'Source',
      attachBill: 'Attach bill / receipt',
      remove: 'Remove transaction',
      confirmRemove: 'Remove this spend from your cycle?',
    },
    addExpense: {
      title: 'Add expense',
      subtitle: 'Manual entry · record, not payment',
      review: 'Review expense',
      useVoice: 'Use voice instead',
      invalidAmount: 'Enter a valid amount above ₹0.',
    },
    voiceScreen: {
      title: 'Voice entry',
      subtitle: 'Speak an amount and what it was for.',
      example: '“Spent 200 on tea”',
      hint: 'Tap Speak and say amount and item.',
      speakNow: 'Speak',
      listening: 'Listening…',
      callout: 'Nothing is saved until you review the parsed details.',
      reviewParsed: 'Review parsed expense',
      enterManual: 'Enter manually',
    },
    expenseConfirm: {
      title: 'Review expense',
      subtitle: 'Check details before saving.',
      amount: 'Amount',
      item: 'Item',
      bucket: 'Bucket',
      method: 'Method',
      dailyLabel: 'Safe to spend / day',
      save: 'Save expense',
      edit: 'Edit',
    },
    calendarScreen: {
      title: 'Cash-flow calendar',
      legendPlanned: 'Planned event',
      legendToday: 'Today',
      thisMonth: 'Scheduled events',
      manageReminders: 'Manage reminders',
      salaryEvent: 'Salary payday',
    },
    billsScreen: {
      title: 'Bills & EMIs',
      subtitle: 'Upcoming commitments and reminders.',
      monthlyTotal: 'Monthly fixed costs',
      addCost: '+ Add fixed cost',
      prefs: 'Notification preferences',
      none: 'No fixed costs added yet.',
    },
    streakScreen: {
      title: 'Your spending habits',
      subtitle: 'Build a habit without guilt.',
      heroLabel: 'Budget streak',
      days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
      withinAllowance: 'Within your daily allowance',
      thisWeek: 'This cycle',
      note: 'Budget streak ≠ no-spend day. Both are tracked separately.',
      noSpendDays: 'No-spend days',
      withinBudget: 'Within budget',
      loggingDays: 'Logging streak',
    },
    planOverview: {
      title: 'Your plan',
      monthlyIncome: 'Monthly income',
      fixedCosts: 'Fixed costs',
      reservedFirst: 'Reserved first',
      leftToPlan: 'Left to plan',
      currentRule: 'Current rule',
      activePill: 'Active',
      changePlan: 'Change plan',
      manageInputs: 'Manage incomes & costs',
      morePlanning: 'More planning',
      rulesRow: 'Rules library',
      rulesSub: 'Compare and customize',
      historyRow: 'Plan history',
      historySub: 'Previous and scheduled versions',
      monthEndRow: 'Month-end review',
      monthEndSub: 'Review and rollover',
    },
    changeTiming: {
      title: 'When should it start?',
      subtitle: 'Your existing plan stays until you confirm.',
      now: 'Right now',
      nowSub: 'Re-plan only remaining money',
      next: 'Next month',
      nextSub: 'Keep this cycle unchanged',
      future: 'Pick a future month',
      futureSub: 'Up to 12 months ahead',
      chooseRule: 'Choose new rule',
      backPlan: 'Back to Plan',
    },
    historyScreen: {
      title: 'Plan history',
      subtitle: 'Your plan versions and scheduled changes.',
      current: 'Current',
      scheduled: 'Scheduled',
      cancelScheduled: 'Cancel scheduled change',
      changePlan: 'Change plan',
      none: 'No plan history yet.',
    },
    goalsOverview: {
      title: 'Your goals',
      subtitle: 'Plan a future you can afford.',
      totalTarget: 'Total target',
      checkDate: 'Check a target date',
      addGoal: '+ Add goal',
      editGoals: 'Add / edit goal',
      viewGoal: 'View goal',
      noGoals: 'No goals added yet.',
    },
    goalDetail: {
      title: 'Goal detail',
      targetAmount: 'Target amount',
      savedSoFar: 'Saved so far',
      targetDate: 'Target date',
      notSet: 'Not set',
      priority: 'Priority',
      checkEarlier: 'Check an earlier date',
      editGoal: 'Edit goal',
      noGoal: 'Select a goal from Goals overview.',
    },
    goalCheckScreen: {
      title: 'Goal-date check',
      subtitle: 'Check whether your current plan hits your target date.',
      needed: 'Needed for goals',
      current: 'Current goal contribution',
      gap: 'Monthly gap',
      onTrack: 'On track',
      needsChange: 'Needs a change',
      suggestedSplit: 'Suggested custom split',
      dailyFloor: 'Daily floor',
      met: 'Met',
      previewFix: 'Review proposed split',
      laterDate: 'Edit goal date',
      noDatedGoals: 'Add a target month to any goal to run a date check.',
    },
    goalPreviewScreen: {
      title: 'Review goal adjustment',
      subtitle: 'Proposed split · nothing changes until you confirm.',
      monthlyContribution: 'Monthly goal contribution',
      dailyFloor: 'Daily floor',
      callout:
        'Nothing changes until you apply. Exact amounts come from the Go money engine.',
      apply: 'Apply proposed plan',
      keep: 'Keep current plan',
    },
    affordScreen: {
      title: 'Purchase check',
      price: 'Purchase price',
      spendRemaining: 'Spend remaining',
      shortfall: 'Shortfall',
      askAnother: 'Ask another question',
      backHome: 'Back to Home',
    },
    moreTools: {
      title: 'More tools',
      subtitle: 'All your planning tools, in one place.',
      everyday: 'Everyday money',
      planningPlus: 'Planning & Plus',
      account: 'Account',
      activity: 'Activity',
      activitySub: 'Transactions and SMS review',
      calendarBills: 'Calendar & bills',
      calendarSub: 'Upcoming commitments',
      streak: 'Budget streak',
      streakSub: 'Build good habits',
      reports: 'Reports & history',
      reportsSub: 'Monthly summaries & CSV',
      packs: 'Plan Packs (M11 preview)',
      packsSub: 'Event and purchase planning',
      insights: 'Spending insights',
      insightsSub: 'Plus · Trial unlocked',
      forecast: 'Cash-flow forecast',
      forecastSub: 'Plus · 6-month trajectory',
      subscriptions: 'Subscriptions',
      subscriptionsSub: 'Plus · recurring detector',
      splitBills: 'Split bills',
      splitBillsSub: 'Dropped from v1 scope',
      receipts: 'Bills & receipts',
      receiptsSub: 'Plus · Photo storage (M13)',
      scanPay: 'Scan & Pay',
      scanPaySub: 'Plus · UPI QR hand-off (FR-68)',
      quickAsk: 'Quick Ask bubble',
      quickAskSub: 'V2 planned floating shortcut',
      pricing: 'PayPlan Plus',
      pricingSub: 'Plans & billing preview (M12)',
      settings: 'Settings',
      settingsSub: 'Privacy, language, lock',
      support: 'Help & support',
      supportSub: 'How PayPlan works offline',
      debugScreens: 'Debug: All 75 Mint screens',
      debugSub: 'DEV-only visual QA browser',
    },
    reports: {
      title: 'Reports',
      subtitle: 'Review and export your financial history.',
      csvTitle: 'CSV export (all phone records)',
      excelTitle: 'Excel workbook (.xlsx)',
      pdfTitle: 'Monthly review summary',
      openPdf: 'Open month-end summary',
      detailTitle: 'Monthly report',
      allocation: 'Planned allocation',
    },
    forecastScreen: {
      title: 'Cash-flow forecast',
      subtitle: 'Plus · illustrative 6-month projection from your engine',
      projectedTitle: 'Projected savings (6 months)',
      callout:
        'Forecasts change whenever income, fixed costs, or logged spends change.',
      viewCalendar: 'Cash-flow calendar',
      explorePlus: 'Plans & pricing',
    },
    subscriptionsScreen: {
      title: 'Subscriptions',
      subtitle: 'Plus · likely recurring payments from your spends',
      totalLabel: 'Estimated recurring total / month',
      none: 'No repeated spends detected yet.',
      callout:
        'Detected from on-device spends and parsed messages. Review for accuracy.',
    },
    splitBillsScreen: {
      title: 'Split bills',
      subtitle: 'Dropped from v1 scope per PayPlan SRS v2.3',
      body: 'Shared expense splitting with friends was deliberately excluded from PayPlan v1 to focus on personal daily budgeting. No money transfer is initiated here.',
      backTools: 'Back to More tools',
    },
    packs: {
      title: 'Plan Packs',
      subtitle: 'M11 Preview · Plan big moments with one-time tools.',
      heroEyebrow: 'Your next milestone',
      heroHeadline: 'Make big plans feel manageable.',
      heroSub: 'One-time purchase (₹49–₹99 / 1 year) or included with Plus.',
      comparePlus: 'Compare with Plus',
      dashboardTitle: 'Wedding plan',
      dashboardSub: 'M11 Preview · ₹99 one-time · illustrative sample',
      eventBudget: 'Event budget',
      paid: 'Paid',
      remaining: 'Remaining',
      budgetTitle: 'Wedding budget',
      paymentsTitle: 'Payment timeline',
      vendorsTitle: 'Vendors',
      contributionsTitle: 'Contributions',
      checklistTitle: 'Milestones',
      whatIfTitle: 'Try a different plan',
      backToPack: 'Back to pack',
    },
    pricing: {
      title: 'Choose what fits',
      subtitle: 'M12 Billing Preview · Google Play Billing not yet wired.',
      freeTitle: 'Free',
      freePrice: '₹0',
      freeBody:
        'Daily planner, SMS tracking, 1 goal + emergency fund, reminders, 2 months editable history, local Ask assistant.',
      continueFree: 'Continue free',
      packsTitle: 'Plan Packs',
      packsPrice: '₹49–₹99',
      packsBody:
        'One-time event planning (1 year active, then read-only), vendors, contributions and pack backup.',
      browsePacks: 'Browse packs (M11)',
      plusTitle: 'PayPlan Plus',
      plusPrice: '₹499/year',
      plusAlt: 'or ₹59/month',
      plusBody:
        'All packs, encrypted backup, unlimited goals/history, insights, forecasts, receipts and Scan & Pay (30-day trial active in dev builds).',
      reviewPlus: 'Review Plus details',
      callout:
        'Billing (M12) is pending Play Console product setup; your phone currently runs in trial mode.',
      plusDetailsTitle: 'PayPlan Plus',
      plusDetailsSub: 'Review before subscribing (M12 preview).',
    },
    quickAsk: {
      title: 'Quick Ask',
      subtitle: 'V2 planned · floating voice shortcut',
      toggleTitle: 'Enable floating bubble',
      toggleDetail: 'Off by default (planned for PayPlan v2)',
      callout:
        'Will require Android display-over-other-apps permission in v2. Today you can ask all 30 questions inside Ask PayPlan.',
      openAsk: 'Open Ask PayPlan',
    },
    floorScreen: {
      title: 'Daily spending floor',
      subtitle: 'Protect a minimum amount in rule suggestions.',
      label: 'Minimum per day (₹)',
      callout:
        'If a suggested split goes below your floor, PayPlan suggests a later date, smaller target, or keeping your plan.',
      save: 'Save floor',
    },
    ignoredScreen: {
      title: 'Ignore rules',
      subtitle: 'Ignored senders never affect your plan.',
      none: 'No "Always ignore" rules saved yet.',
      remove: 'Remove rule',
      reviewSms: 'Review SMS',
    },
    widgetScreen: {
      title: 'Daily widget',
      subtitle: 'Preview the home-screen safe-to-spend widget.',
      heroEyebrow: 'PayPlan · Safe to spend',
      callout:
        'Add the widget from Android’s home-screen widget picker. App lock hides the amount when locked.',
      refresh: 'Refresh widget snapshot',
      refreshed: 'Widget snapshot updated.',
      lockedHidden: 'Hidden while App Lock is enabled.',
      unavailableHidden: 'Open your active plan to publish today’s figure.',
    },
    lockScreen: {
      title: 'App lock',
      subtitle: 'Keep your financial information private.',
      toggleLabel: 'Require device unlock',
      toggleDetail: 'Fingerprint, face or phone PIN',
      callout:
        'If no screen lock is configured, set one in Android security settings first. No separate PayPlan PIN.',
      openDeviceSettings: 'Open device security settings',
      previewLocked: 'Preview locked screen',
    },
    backupScreen: {
      title: 'Backup & restore',
      subtitle: 'M10 Server Planned · end-to-end encrypted data',
      cloudLabel: 'Cloud backup',
      cloudStatus: 'Not connected yet (M10 backend on hold)',
      offPill: 'Off',
      callout:
        'Backups will be encrypted on your phone before upload so the server and admins can never read your money data.',
    },
    privacyScreen: {
      title: 'Privacy & data',
      subtitle: 'You control your information.',
      localLabel: 'On-device money data',
      localDetail: 'Encrypted SQLCipher database with Keystore key',
      exportLabel: 'Export my data',
      exportDetail: 'Share CSV or Excel records',
      deleteLabel: 'Erase phone data / Delete',
      deleteDetail: 'Clear all PayPlan data stored on this phone',
      callout:
        'PayPlan never sells your data or exposes your financial records to admins.',
    },
    deleteScreen: {
      title: 'Delete your data?',
      subtitle: 'Erase phone data or permanently delete your PayPlan account.',
      warning:
        'Your encrypted local database, spends, plans, and keys on this phone will be permanently wiped. Your PayPlan cloud account (if any) is separate.',
      localTitle: 'Erase local data on this phone',
      typeHint: 'Type DELETE to confirm',
      confirmBtn: 'Erase all phone data',
      cancelBtn: 'Cancel',
      serverTitle: 'Delete PayPlan account',
      serverSubtitle:
        'Permanently delete your backend account and sign-in credentials.',
      serverWarning:
        'Your email, password, Google link, and active sessions are erased immediately. Backup artifacts are scheduled for deletion within 30 days (DPDP Act).',
      proofMethodLabel: 'Confirm with',
      proofPassword: 'Current password',
      proofGoogle: 'Google sign-in',
      googleProofHint:
        'You will be asked to confirm with your linked Google account when submitting.',
      confirmServerCheck:
        'I understand this permanently deletes my PayPlan account',
      wipeLocalCheck: 'Also erase all financial data stored on this phone',
      serverConfirmBtn: 'Delete PayPlan account',
      successTitle: 'Account deletion queued',
      successBody:
        'Your PayPlan account and active sessions have been deleted. Scheduled artifact cleanup completes within 30 days.',
      ticketLabel: 'Request ID',
      dueAtLabel: 'Completion due by',
      localPreservedNotice:
        'Your offline financial data on this phone was preserved.',
      localWipedNotice:
        'Your local financial data on this phone was also erased.',
      doneBtn: 'Done',
      errors: {
        confirm_required: 'Confirm that you want to delete your account.',
        password_required: 'Enter your current password.',
        invalid_credentials: 'Current password is incorrect.',
        google_failed: 'Google verification failed. Try again.',
        account_blocked: 'This account is blocked.',
        validation_error: 'Check your verification details and try again.',
        rate_limited: (seconds?: number) =>
          seconds && seconds > 0
            ? `Too many attempts. Try again in ${seconds}s.`
            : 'Too many attempts. Wait a moment and try again.',
        network: 'No connection. Check your internet and try again.',
        service_unavailable: 'Account deletion service is unavailable.',
        unauthorized:
          'Your session ended. Sign in again to delete your account.',
        unknown: 'Could not delete account. Try again.',
      },
    },
    supportScreen: {
      title: 'How can we help?',
      subtitle: 'Find answers or jump straight to key tools.',
      howSafe: 'How safe-to-spend works',
      howSafeSub: 'Spend remaining ÷ days remaining in your cycle',
      howSms: 'How SMS tracking works',
      howSmsSub: 'On-device bank SMS parsing, optional permission',
      reportSms: 'Review unsorted SMS',
      reportSmsSub: 'Fix or classify waiting transactions',
      backupRow: 'Backup and restore status',
      backupSub: 'End-to-end encrypted backup plan (M10)',
    },
    debugScreen: {
      title: '01 · Mint 75-Screen QA',
      subtitle:
        'DEV-only reviewer covering all 75 screens in the Mint library.',
    },
  },
};

export type Strings = typeof en;
