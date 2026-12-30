import type { Strings } from './en';

/**
 * Malayalam strings. Typed against `en`, so every key must be translated.
 * Machine-drafted: a native speaker reviews these before launch.
 */
export const ml: Strings = {
  appName: 'PayPlan',
  tagline: 'പ്ലാൻ · ട്രാക്ക് · ചോദിക്കൂ',
  engineReady: 'മണി എഞ്ചിൻ തയ്യാർ',
  engineFailed:
    'മണി എഞ്ചിൻ തുടങ്ങാനായില്ല. ദയവായി PayPlan വീണ്ടും ഇൻസ്റ്റാൾ ചെയ്യൂ.',
  migrationNote: 'React Native പ്രിവ്യൂ ബിൽഡ്',

  common: {
    back: 'പിന്നോട്ട്',
    next: 'അടുത്തത്',
    done: 'കഴിഞ്ഞു',
    save: 'സേവ് ചെയ്യൂ',
    cancel: 'റദ്ദാക്കൂ',
    close: 'അടയ്ക്കൂ',
    edit: 'മാറ്റൂ',
    remove: 'നീക്കം ചെയ്യൂ',
    stepOf: (step: number, total: number) => `ഘട്ടം ${step} / ${total}`,
    rupee: '₹',
    somethingWrong: 'എന്തോ പിശക് സംഭവിച്ചു. വീണ്ടും ശ്രമിക്കൂ.',
    skip: 'ഇപ്പോൾ വേണ്ട',
  },

  auth: {
    headline: 'നിങ്ങളുടെ മണി പ്ലാൻ, സുരക്ഷിതവും സ്വകാര്യവും',
    body: 'പ്ലാൻ ബാക്കപ്പ് ചെയ്യാനും പുതിയ ഫോണിൽ തിരികെ കൊണ്ടുവരാനും സൈൻ ഇൻ ചെയ്യൂ.',
    google: 'Google ഉപയോഗിച്ച് തുടരൂ',
    or: 'അല്ലെങ്കിൽ',
    emailLabel: 'ഇമെയിൽ വിലാസം',
    emailPlaceholder: 'you@example.com',
    passwordLabel: 'പാസ്‌വേഡ്',
    newPasswordLabel: 'പുതിയ പാസ്‌വേഡ് (10+ അക്ഷരങ്ങൾ)',
    currentPasswordLabel: 'നിലവിലെ പാസ്‌വേഡ്',
    tokenLabel: 'വെരിഫിക്കേഷൻ / റീസെറ്റ് ലിങ്ക് അല്ലെങ്കിൽ ടോക്കൺ',
    tokenPlaceholder: 'ഇമെയിലിൽ നിന്നുള്ള ലിങ്ക് അല്ലെങ്കിൽ ടോക്കൺ നൽകൂ',
    signIn: 'സൈൻ ഇൻ',
    createAccount: 'അക്കൗണ്ട് തുടങ്ങൂ',
    haveAccount: 'അക്കൗണ്ട് ഉണ്ടോ? സൈൻ ഇൻ ചെയ്യൂ',
    forgotPassword: 'പാസ്‌വേഡ് മറന്നോ?',
    forgotTitle: 'പാസ്‌വേഡ് റീസെറ്റ് ചെയ്യൂ',
    sendResetLink: 'റീസെറ്റ് ലിങ്ക് അയയ്ക്കൂ',
    haveResetToken: 'എന്റെ പക്കൽ റീസെറ്റ് ലിങ്ക് ഉണ്ട്',
    resetPassword: 'പാസ്‌വേഡ് മാറ്റൂ',
    verifyEmailTitle: 'ഇമെയിൽ സ്ഥിരീകരിക്കൂ',
    verifyEmail: 'ഇമെയിൽ സ്ഥിരീകരിക്കൂ',
    verifyWithGoogle: 'Google ഉപയോഗിച്ച് സ്ഥിരീകരിക്കൂ',
    haveVerifyToken: 'വെരിഫിക്കേഷൻ ലിങ്ക് ഉണ്ട്',
    resendVerification: 'വെരിഫിക്കേഷൻ ഇമെയിൽ വീണ്ടും അയയ്ക്കൂ',
    resendIn: (seconds: number) => `${seconds} സെക്കൻഡിൽ വീണ്ടും അയയ്ക്കാം`,
    backToSignIn: 'സൈൻ ഇൻ പേജിലേക്ക് മടങ്ങൂ',
    registerNotice:
      'ഈ ഇമെയിൽ രജിസ്റ്റർ ചെയ്യാൻ കഴിയുമെങ്കിൽ വെരിഫിക്കേഷൻ ലിങ്ക് അയച്ചിട്ടുണ്ട്. ഇൻബോക്സ് പരിശോധിക്കൂ.',
    forgotNotice:
      'യോഗ്യമായ അക്കൗണ്ട് ഉണ്ടെങ്കിൽ റീസെറ്റ് ലിങ്ക് അയച്ചിട്ടുണ്ട്. ഇൻബോക്സ് പരിശോധിക്കൂ.',
    verifiedNotice: 'ഇമെയിൽ സ്ഥിരീകരിച്ചു. ഇപ്പോൾ സൈൻ ഇൻ ചെയ്യാം.',
    resetSuccessNotice:
      'പാസ്‌വേഡ് മാറ്റി. പുതിയ പാസ്‌വേഡ് ഉപയോഗിച്ച് സൈൻ ഇൻ ചെയ്യൂ.',
    resendNotice: 'സ്ഥിരീകരണം ആവശ്യമാണെങ്കിൽ പുതിയ ലിങ്ക് അയച്ചിട്ടുണ്ട്.',
    noAccount: 'അക്കൗണ്ട് ഇല്ലാതെ തുടരൂ',
    noAccountHint:
      'എല്ലാം ഓഫ്‌ലൈനായി പ്രവർത്തിക്കും. പിന്നീട് സെറ്റിംഗ്സിൽ നിന്ന് സൈൻ ഇൻ ചെയ്യാം.',
    legal:
      'തുടരുന്നതിലൂടെ നിങ്ങൾ നിബന്ധനകളും സ്വകാര്യതാ നയവും അംഗീകരിക്കുന്നു.',
    privacy: 'നിങ്ങളുടെ SMS-ഉം ചെലവുകളും ഈ ഫോൺ വിട്ട് പോകില്ല.',
    errors: {
      unavailable:
        'ഈ പതിപ്പിൽ സൈൻ ഇൻ ഇതുവരെ ലഭ്യമല്ല. അക്കൗണ്ട് ഇല്ലാതെ തുടരാം.',
      cancelled: 'സൈൻ ഇൻ റദ്ദാക്കി.',
      no_google_account:
        'ഈ ഫോണിൽ Google അക്കൗണ്ട് ഇല്ല. ഫോൺ Settings-ൽ ഒന്ന് ചേർക്കൂ, അല്ലെങ്കിൽ ഇമെയിൽ ഉപയോഗിക്കൂ.',
      google_failed:
        'Google സൈൻ ഇൻ നടന്നില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ ഇമെയിൽ ഉപയോഗിക്കൂ.',
      network: 'കണക്ഷൻ ഇല്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
      invalid_email: 'ശരിയായ ഇമെയിൽ വിലാസം നൽകൂ.',
      invalid_password: 'പാസ്‌വേഡ് 10 മുതൽ 128 വരെ അക്ഷരങ്ങളായിരിക്കണം.',
      password_required: 'പാസ്‌വേഡ് നൽകൂ.',
      token_required: 'ഇമെയിലിൽ നിന്നുള്ള ലിങ്ക് അല്ലെങ്കിൽ ടോക്കൺ നൽകൂ.',
      invalid_credentials: 'ഇമെയിലോ പാസ്‌വേഡോ തെറ്റാണ്.',
      email_not_verified: 'സൈൻ ഇൻ ചെയ്യുന്നതിന് മുമ്പ് ഇമെയിൽ സ്ഥിരീകരിക്കൂ.',
      account_link_required:
        'ഈ ഇമെയിലിൽ പാസ്‌വേഡ് അക്കൗണ്ട് നിലവിലുണ്ട്. ആദ്യം ഇമെയിലും പാസ്‌വേഡും ഉപയോഗിച്ച് സൈൻ ഇൻ ചെയ്ത ശേഷം Account settings-ൽ Google ലിങ്ക് ചെയ്യൂ.',
      google_already_linked:
        'Google സൈൻ ഇൻ ഇതിനകം ഈ അക്കൗണ്ടുമായോ മറ്റൊരു അക്കൗണ്ടുമായോ ലിങ്ക് ചെയ്തിട്ടുണ്ട്.',
      email_mismatch:
        'Google അക്കൗണ്ടിന്റെ ഇമെയിൽ നിങ്ങളുടെ PayPlan ഇമെയിലുമായി പൊരുത്തപ്പെടുന്നില്ല.',
      consent_required: 'Google സൈൻ ഇൻ ലിങ്ക് ചെയ്യാൻ സമ്മതം നൽകൂ.',
      account_blocked: 'ഈ അക്കൗണ്ട് ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
      invalid_token:
        'ഈ ലിങ്ക് അസാധുവാണ് അല്ലെങ്കിൽ കാലാവധി കഴിഞ്ഞു. പുതിയത് ചോദിക്കൂ.',
      validation_error: 'നൽകിയ വിവരങ്ങൾ പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
      password_reuse:
        'നിലവിലെ പാസ്‌വേഡിൽ നിന്ന് വ്യത്യസ്തമായ പുതിയ പാസ്‌വേഡ് നൽകൂ.',
      rate_limited: (seconds?: number) =>
        seconds && seconds > 0
          ? `വളരെയധികം ശ്രമങ്ങൾ. ${seconds} സെക്കൻഡിന് ശേഷം വീണ്ടും ശ്രമിക്കൂ.`
          : 'വളരെയധികം ശ്രമങ്ങൾ. കുറച്ച് മിനിറ്റ് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ.',
      service_unavailable:
        'അക്കൗണ്ട് സേവനം താൽക്കാലികമായി ലഭ്യമല്ല. ഓഫ്‌ലൈൻ പ്ലാൻ തുടർന്നും പ്രവർത്തിക്കും.',
      unknown: 'എന്തോ പിശക് സംഭവിച്ചു. വീണ്ടും ശ്രമിക്കൂ.',
    },
  },

  account: {
    sectionTitle: 'അക്കൗണ്ട്',
    signInTitle: 'സൈൻ ഇൻ ചെയ്യൂ അല്ലെങ്കിൽ അക്കൗണ്ട് തുടങ്ങൂ',
    signInBody:
      'പ്ലാൻ ബാക്കപ്പ് ചെയ്യാനും മറ്റ് ഉപകരണങ്ങളിൽ ലഭിക്കാനും. അക്കൗണ്ട് ഇല്ലാതെയും എല്ലാം ഓഫ്‌ലൈനായി പ്രവർത്തിക്കും.',
    myAccountTitle: 'എന്റെ അക്കൗണ്ട്',
    myAccountBody: 'പ്രൊഫൈൽ, സൈൻ-ഇൻ രീതികൾ, ഉപകരണങ്ങൾ, ലോഗ് ഔട്ട്',
    title: 'എന്റെ അക്കൗണ്ട്',
    verifiedBadge: 'ഇമെയിൽ സ്ഥിരീകരിച്ചു',
    unverifiedBadge: 'ഇമെയിൽ സ്ഥിരീകരിച്ചിട്ടില്ല',
    preferredLanguage: 'ഇഷ്ടമുള്ള ഭാഷ',
    langEn: 'English',
    langMl: 'മലയാളം',
    langHi: 'ഹിന്ദി',
    signInMethods: 'സൈൻ-ഇൻ രീതികൾ',
    methodPassword: 'ഇമെയിലും പാസ്‌വേഡും',
    methodGoogle: 'Google',
    linkGoogleTitle: 'Google അക്കൗണ്ട് ലിങ്ക് ചെയ്യൂ',
    linkGoogleBody: 'നിലവിലെ പാസ്‌വേഡ് ഉപയോഗിച്ച് Google സൈൻ ഇൻ ചേർക്കൂ.',
    linkGoogleConsent:
      'എന്റെ അക്കൗണ്ടിലേക്ക് Google സൈൻ ഇൻ ലിങ്ക് ചെയ്യാൻ സമ്മതിക്കുന്നു',
    linkGooglePasswordLabel: 'നിലവിലെ പാസ്‌വേഡ്',
    linkGoogleButton: 'Google അക്കൗണ്ട് ലിങ്ക് ചെയ്യൂ',
    linkGoogleSuccess: 'Google സൈൻ ഇൻ നിങ്ങളുടെ അക്കൗണ്ടുമായി ലിങ്ക് ചെയ്തു.',
    manageDevicesTitle: 'ഉപകരണങ്ങൾ നിയന്ത്രിക്കൂ',
    manageDevicesBody: 'നിങ്ങളുടെ അക്കൗണ്ടിൽ സജീവമായ സെഷനുകൾ',
    currentDeviceBadge: 'ഈ ഉപകരണം',
    revokeDevice: 'നീക്കം ചെയ്യൂ',
    revokeConfirmTitle: 'ഈ ഉപകരണം നീക്കം ചെയ്യണോ?',
    revokeConfirmBody:
      'ഈ സെഷൻ സൈൻ ഔട്ട് ആകും. ഈ ഫോണിലെ സാമ്പത്തിക വിവരങ്ങൾ സുരക്ഷിതമായി തുടരും.',
    revokeCurrentConfirmBody:
      'ഇത് നിങ്ങളുടെ ഇപ്പോഴത്തെ ഉപകരണമാണ്. ഓഫ്‌ലൈൻ പ്ലാനിനെ ബാധിക്കാതെ നിങ്ങൾ സൈൻ ഔട്ട് ആകും.',
    logout: 'ലോഗ് ഔട്ട്',
    logoutAll: 'എല്ലാ ഉപകരണങ്ങളിൽ നിന്നും ലോഗ് ഔട്ട്',
    deleteAccount: 'അക്കൗണ്ട് ഇല്ലാതാക്കൂ',
    logoutAllConfirmTitle: 'എല്ലായിടത്തും ലോഗ് ഔട്ട് ചെയ്യണോ?',
    logoutAllConfirmBody:
      'എല്ലാ ഉപകരണങ്ങളിലെയും സജീവ സെഷനുകൾ സൈൻ ഔട്ട് ആകും. ഫോണിലെ വിവരങ്ങൾ സുരക്ഷിതമായി തുടരും.',
    confirm: 'ഉറപ്പാക്കൂ',
    cancel: 'വേണ്ട',
    loading: 'അക്കൗണ്ട് വിവരങ്ങൾ ലോഡ് ചെയ്യുന്നു…',
    retry: 'വീണ്ടും ശ്രമിക്കൂ',
    noSessions: 'സജീവ സെഷനുകളൊന്നുമില്ല.',
    sessionRevokedNotice: 'ഉപകരണ സെഷൻ നീക്കം ചെയ്തു.',
    errors: {
      session_not_found: 'ഈ സെഷൻ ഇപ്പോൾ സജീവമല്ല.',
      rate_limited: (seconds?: number) =>
        seconds && seconds > 0
          ? `വളരെയധികം ശ്രമങ്ങൾ. ${seconds} സെക്കൻഡിന് ശേഷം വീണ്ടും ശ്രമിക്കൂ.`
          : 'വളരെയധികം ശ്രമങ്ങൾ. അല്പം കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ.',
      network: 'കണക്ഷൻ ഇല്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
      service_unavailable: 'അക്കൗണ്ട് സേവനം താൽക്കാലികമായി ലഭ്യമല്ല.',
      unauthorized: 'നിങ്ങളുടെ സെഷൻ അവസാനിച്ചു. വീണ്ടും സൈൻ ഇൻ ചെയ്യൂ.',
      account_blocked: 'ഈ അക്കൗണ്ട് ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
      invalid_credentials: 'നിലവിലെ പാസ്‌വേഡ് തെറ്റാണ്.',
      google_already_linked:
        'Google സൈൻ ഇൻ ഇതിനകം ഈ അക്കൗണ്ടുമായോ മറ്റൊരു അക്കൗണ്ടുമായോ ലിങ്ക് ചെയ്തിട്ടുണ്ട്.',
      email_mismatch:
        'Google അക്കൗണ്ടിന്റെ ഇമെയിൽ നിങ്ങളുടെ PayPlan ഇമെയിലുമായി പൊരുത്തപ്പെടുന്നില്ല.',
      google_failed: 'Google സൈൻ ഇൻ നടന്നില്ല. വീണ്ടും ശ്രമിക്കൂ.',
      consent_required: 'ആദ്യം Google സൈൻ ഇൻ ലിങ്ക് ചെയ്യാൻ സമ്മതം നൽകൂ.',
      password_required: 'നിലവിലെ പാസ്‌വേഡ് നൽകൂ.',
      unknown: 'അക്കൗണ്ട് അപ്ഡേറ്റ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    },
  },

  welcome: {
    title: 'നിങ്ങളുടെ ശമ്പളം പ്ലാൻ ചെയ്യൂ',
    titleAccent: '2 മിനിറ്റിൽ',
    body: 'ഒരു ലളിതമായ നിയമം കൊണ്ട് വരുമാനം വിഭജിക്കൂ, ചെലവ് സ്വയം ട്രാക്ക് ചെയ്യൂ, വാങ്ങും മുൻപ് ചോദിക്കൂ.',
    trustTitle: 'നിങ്ങളുടെ പണം ഞങ്ങൾ ഒരിക്കലും കൈവശം വെക്കില്ല.',
    trustBody: 'പ്ലാൻ ചെയ്യാനും ട്രാക്ക് ചെയ്യാനും മാത്രം സഹായിക്കുന്നു.',
    chooseLanguage: 'ഭാഷ തിരഞ്ഞെടുക്കൂ',
    start: 'തുടങ്ങാം',
  },

  language: {
    en: 'ഇംഗ്ലീഷ്',
    enNative: 'English',
    ml: 'മലയാളം',
    mlNative: 'മലയാളം',
    hi: 'ഹിന്ദി',
    hiNative: 'हिन्दी',
  },

  font: {
    title: 'ഒരു ഫോണ്ട് തിരഞ്ഞെടുക്കുക',
    subtitle: 'സെറ്റിങ്സിൽ എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.',
    sample: 'ദിവസം ₹675 ചെലവാക്കാം',
    next: 'അടുത്തത്',
    names: {
      system: 'ഫോണിന്റെ ഫോണ്ട്',
      inter: 'Inter',
      jakarta: 'Plus Jakarta Sans',
      serif: 'Source Serif',
    },
    details: {
      system: 'ഫോൺ എല്ലായിടത്തും ഉപയോഗിക്കുന്ന ഫോണ്ട്',
      inter: 'വൃത്തിയുള്ളതും പ്രൊഫഷണലും',
      jakarta: 'പ്രൊഫഷണൽ, അൽപ്പം വൃത്താകൃതി',
      serif: 'ക്ലാസിക്, ഒരു പുസ്തകം പോലെ',
    },
  },

  age: {
    title: 'നിങ്ങളുടെ പ്രായം?',
    subtitle: 'അനുയോജ്യമായ പ്ലാൻ നിർദ്ദേശിക്കാൻ ഇത് സഹായിക്കും.',
    bands: {
      '18_24': '18–24',
      '25_34': '25–34',
      '35_44': '35–44',
      '45_59': '45–59',
      '60_plus': '60+',
    },
    under18: '18-ന് താഴെ',
    under18Note:
      'ഇപ്പോൾ PayPlan 18 വയസ്സും അതിനു മുകളിലുമുള്ളവർക്ക് മാത്രമാണ്.',
  },

  occupation: {
    title: 'നിങ്ങളെ ഏറ്റവും നന്നായി വിവരിക്കുന്നത്?',
    subtitle: 'ഏറ്റവും അടുത്തത് തിരഞ്ഞെടുക്കൂ.',
    options: {
      student: 'വിദ്യാർത്ഥി',
      first_job: 'ആദ്യ ജോലി',
      salaried: 'ശമ്പളക്കാരൻ / ശമ്പളക്കാരി',
      family: 'കുടുംബം / മിഡ്-കരിയർ',
      freelancer: 'ഫ്രീലാൻസർ / ഗിഗ് ജോലി',
      retired: 'വിരമിച്ചവർ',
      other: 'മറ്റെന്തെങ്കിലും',
    },
  },

  income: {
    title: 'നിങ്ങളുടെ പണം എവിടെ നിന്ന് വരുന്നു?',
    subtitle: 'എല്ലാ വരുമാനവും ചേർക്കൂ. ഏകദേശ തുക മതി.',
    addFirst: 'ആദ്യ വരുമാനം ചേർക്കൂ',
    addAnother: 'മറ്റൊരു വരുമാനം ചേർക്കൂ',
    sheetTitle: 'വരുമാനം ചേർക്കൂ',
    sheetTitleAnother: 'മറ്റൊരു വരുമാനം ചേർക്കൂ',
    type: 'തരം',
    amountMonthly: 'മാസത്തിലെ തുക',
    amountEstimate: 'സാധാരണ തുക (ഏകദേശം മതി)',
    minimum: 'ഏറ്റവും കുറഞ്ഞ സാധാരണ മാസം',
    minimumHint: 'ഇതിൽ ഞങ്ങൾ പ്ലാൻ ചെയ്യും, അതിനാൽ മോശം മാസം പ്ലാൻ തകർക്കില്ല.',
    frequency: 'എത്ര ഇടവിട്ട് വരുന്നു?',
    monthly: 'മാസംതോറും',
    irregular: 'ക്രമമില്ലാതെ',
    payDay: 'സാധാരണ ശമ്പള ദിവസം (1–31)',
    monthlyOn: (day: number) => `മാസംതോറും · ${day}-ന്`,
    irregularAbout: 'ക്രമമില്ലാതെ',
    types: {
      salary: 'ശമ്പളം',
      freelance: 'ഫ്രീലാൻസ്',
      business: 'ബിസിനസ്',
      pension: 'പെൻഷൻ',
      rent: 'കിട്ടുന്ന വാടക',
      allowance: 'പോക്കറ്റ് മണി',
      other: 'മറ്റുള്ളവ',
    },
  },

  fixed: {
    title: 'എന്തായാലും എല്ലാ മാസവും അടയ്ക്കുന്നത് എന്തൊക്കെ?',
    subtitle: 'വാടക, EMI, ബില്ലുകൾ. പിന്നീടും ചേർക്കാം.',
    none: 'സ്ഥിര ചെലവുകൾ ഇല്ല',
    addOwn: '+ സ്വന്തമായി ചേർക്കൂ',
    sheetTitle: 'സ്വന്തം സ്ഥിര ചെലവ് ചേർക്കൂ',
    sheetSubtitle: 'എന്തായാലും അടയ്ക്കുന്നത്: ജിം, ഹോസ്റ്റൽ, സ്കൂൾ ഫീസ്…',
    name: 'പേര്',
    amount: 'തുക',
    dueDay: 'അടയ്ക്കേണ്ട ദിവസം',
    dueOn: (day: number) => `${day}-ന് അടയ്ക്കണം`,
    dueMonth: 'അടുത്ത അടയ്ക്കേണ്ട മാസം (ഓർമ്മപ്പെടുത്തലിന്)',
    pickDueMonth: 'അടുത്ത അടയ്ക്കേണ്ട മാസം തിരഞ്ഞെടുക്കൂ',
    dueMonthHint: 'അലർട്ടിനായി മാസം തിരഞ്ഞെടുക്കൂ',
    noDueMonth: 'ഓർമ്മപ്പെടുത്തൽ വേണ്ട — പിന്നീട് നൽകാം',
    dueOnMonth: (day: number, month: string) =>
      `${day}-ന് അടയ്ക്കണം (${month})`,
    repeats: 'ആവർത്തനം',
    repeatEvery: {
      1: 'മാസംതോറും',
      2: '2 മാസം കൂടുമ്പോൾ',
      3: '3 മാസം കൂടുമ്പോൾ',
      6: '6 മാസം കൂടുമ്പോൾ',
      12: 'വർഷംതോറും',
    } as Record<number, string>,
    notMonthlyHint: 'മാസംതോറും അല്ലേ? എല്ലാ മാസവും കുറച്ച് മാറ്റിവെക്കാം.',
    setAside: (amount: string) => `മാസം ${amount} മാറ്റിവയ്ക്കും`,
    add: 'സ്ഥിര ചെലവ് ചേർക്കൂ',
    presets: {
      rent: 'വാടക',
      emi: 'EMI',
      bills: 'ബില്ലുകൾ',
      insurance: 'ഇൻഷുറൻസ്',
      phone_internet: 'ഫോൺ & ഇന്റർനെറ്റ്',
      school_fees: 'സ്കൂൾ ഫീസ്',
      family_support: 'കുടുംബ സഹായം',
    },
  },

  goal: {
    title: 'എന്തിനെങ്കിലും വേണ്ടി സേവ് ചെയ്യുന്നുണ്ടോ?',
    subtitle:
      'നിങ്ങളുടെ പ്ലാനിനായി ഒരു ലക്ഷ്യം തിരഞ്ഞെടുക്കൂ. എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.',
    v1Limit:
      'PayPlan v1-ൽ എമർജൻസി ഫണ്ടിനൊപ്പം 1 ലക്ഷ്യം മാത്രമേ അനുവദിക്കൂ (v2-ൽ 5 വരെ). മാറ്റാൻ അത് എഡിറ്റ് ചെയ്യുകയോ നീക്കം ചെയ്യുകയോ ചെയ്യൂ.',
    yourOwn: 'സ്വന്തം',
    saved: 'ഇതുവരെ സേവ് ചെയ്തത് (ഐച്ഛികം)',
    savedReadOnlyNote:
      'രേഖപ്പെടുത്തിയ സമ്പാദ്യം Goal details-ലാണ് സൂക്ഷിക്കുന്നത്. അത് മാറ്റാൻ അവിടെ നിന്ന് Record savings അല്ലെങ്കിൽ Withdraw ഉപയോഗിക്കൂ.',
    saveGoal: 'ലക്ഷ്യം ചേർക്കൂ',
    moveUp: (name: string) => `${name} മുകളിലേക്ക്`,
    moveDown: (name: string) => `${name} താഴേക്ക്`,
    savedOf: (saved: string) => `${saved} സേവ് ചെയ്തു`,
    name: 'ലക്ഷ്യത്തിന്റെ പേര്',
    target: 'ലക്ഷ്യ തുക',
    targetDate: 'ലക്ഷ്യ തീയതി (ഐച്ഛികം)',
    pickDate: 'ഒരു മാസം തിരഞ്ഞെടുക്കൂ',
    setDate: 'തീയതി സെറ്റ് ചെയ്യൂ',
    noDate: 'തീയതി വേണ്ട — ആപ്പ് തീരുമാനിക്കട്ടെ',
    dateCheckNote: 'പ്ലാൻ തയ്യാറായാൽ ഉടൻ ഈ തീയതി ഞങ്ങൾ പരിശോധിക്കും.',
    skip: 'ഇപ്പോൾ വേണ്ട',
    presets: {
      trip: 'യാത്ര',
      bike: 'ബൈക്ക്',
      phone: 'ഫോൺ',
      wedding: 'വിവാഹം',
      course: 'കോഴ്സ്',
    },
    months: [
      'ജനു',
      'ഫെബ്രു',
      'മാർ',
      'ഏപ്രി',
      'മേയ്',
      'ജൂൺ',
      'ജൂലൈ',
      'ഓഗ',
      'സെപ്',
      'ഒക്',
      'നവം',
      'ഡിസം',
    ],
    monthsLong: [
      'ജനുവരി',
      'ഫെബ്രുവരി',
      'മാർച്ച്',
      'ഏപ്രിൽ',
      'മേയ്',
      'ജൂൺ',
      'ജൂലൈ',
      'ഓഗസ്റ്റ്',
      'സെപ്റ്റംബർ',
      'ഒക്ടോബർ',
      'നവംബർ',
      'ഡിസംബർ',
    ],
  },

  payer: {
    title: 'സ്ഥിര ചെലവുകൾ ഏത് വരുമാനത്തിൽ നിന്ന്?',
    subtitle: 'വാടക, EMI, ബില്ലുകൾ ആദ്യം ഇതിൽ നിന്ന് പോകും.',
    suggested: 'നിർദ്ദേശിച്ചത്',
    hint: 'മതിയാകാതെ വന്നാൽ ബാക്കി അടുത്ത വലിയ വരുമാനത്തിൽ നിന്ന് എടുക്കും.',
  },

  plan: {
    chooseTitle: 'നിങ്ങളുടെ പണത്തിന് ഒരു പ്ലാൻ തിരഞ്ഞെടുക്കൂ',
    chooseSubtitle: (toPlan: string) =>
      `സ്ഥിര ചെലവുകൾക്ക് ശേഷം മാസം ${toPlan} പ്ലാൻ ചെയ്യാനുണ്ട്.`,
    breakdown: (income: string, fixed: string, toPlan: string) =>
      `വരുമാനം ${income} − സ്ഥിര ചെലവുകൾ ${fixed} = പ്ലാൻ ചെയ്യാൻ ${toPlan}.`,
    zeroToPlan:
      'സ്ഥിര ചെലവുകൾക്ക് ശേഷം പ്ലാൻ ചെയ്യാൻ തുക ബാക്കിയില്ല. തുക കാണാൻ വരുമാനം കൂട്ടുകയോ സ്ഥിര ചെലവ് കുറയ്ക്കുകയോ ചെയ്യൂ.',
    editIncome: 'വരുമാനം മാറ്റൂ',
    editFixedCosts: 'സ്ഥിര ചെലവുകൾ മാറ്റൂ',
    recommended: 'നിങ്ങൾക്കായി നിർദ്ദേശിച്ചത്',
    advanced: 'അഡ്വാൻസ്ഡ്',
    perMonth: 'മാസം',
    perWeek: 'ആഴ്ച',
    perDay: 'ദിവസം',
    day: 'ദിവസം',
    week: 'ആഴ്ച',
    month: 'മാസം',
    youCanSpend: 'ചെലവാക്കാം',
    youSetAside: 'മാറ്റിവെക്കും',
    yourSplit: 'നിങ്ങളുടെ വിഭജനം',
    howItWorks: 'ഇത് എങ്ങനെ പ്രവർത്തിക്കുന്നു',
    appliedTo: (toPlan: string) =>
      `സ്ഥിര ചെലവുകൾക്ക് ശേഷം ബാക്കിയുള്ള ${toPlan}-ൽ.`,
    whereSavingsGo: 'നിങ്ങളുടെ സമ്പാദ്യം എവിടേക്ക്',
    savingsOrder: (amount: string) => `മാസം ${amount}, ഈ ക്രമത്തിൽ.`,
    readyBy: 'തയ്യാറാകുന്നത്',
    notWithinYears: '50 വർഷത്തിനുള്ളിൽ ഇല്ല',
    alreadyThere: 'ഇതിനകം എത്തി',
    goodFor: 'അനുയോജ്യം',
    tradeOff: 'പോരായ്മ',
    chooseThis: 'ഈ നിയമം തിരഞ്ഞെടുക്കൂ',
    confirmTitle: 'ഈ നിയമം ഉറപ്പിക്കണോ?',
    confirmBody: (rule: string) =>
      `നിങ്ങളുടെ വരുമാനത്തിന് ${rule} ഉറപ്പിക്കുന്നു. എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.`,
    confirm: 'ഉറപ്പിക്കൂ',
    goBack: 'തിരികെ',
    saved: (rule: string) => `പ്ലാൻ സേവ് ചെയ്തു: ${rule}`,
    alreadyChangedToday: (date: string) =>
      `ഇന്ന് പ്ലാൻ മാറ്റി. ${date}-ന് വീണ്ടും മാറ്റാം.`,
    shortfall: (amount: string) =>
      `സ്ഥിര ചെലവുകൾ വരുമാനത്തേക്കാൾ ${amount} കൂടുതലാണ്. പ്ലാൻ ഉണ്ടാക്കാൻ ഒരു ചെലവ് കുറയ്ക്കുകയോ വരുമാനം ചേർക്കുകയോ ചെയ്യൂ.`,
    noIncome: 'ആദ്യം ഒരു വരുമാനം ചേർക്കൂ.',
    engineFailed: 'പ്ലാൻ കണക്കാക്കാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    customTitle: 'സ്വന്തം വിഭജനം സെറ്റ് ചെയ്യൂ',
    customSubtitle: 'ഓരോ ഭാഗവും നീക്കൂ. ആകെ 100% ആകണം.',
    total: (percent: number) => `ആകെ ${percent}%`,
    perfect: 'കൃത്യം',
    over: (percent: number) => `${percent}% കൂടുതൽ`,
    under: (percent: number) => `${percent}% കൂട്ടൂ`,
    overNote: (amount: string, toPlan: string) =>
      `പ്ലാൻ ചെയ്യാനുള്ള ${toPlan}-നേക്കാൾ ${amount} കൂടുതലാണ്. ഒരു ഭാഗം കുറയ്ക്കൂ.`,
    underNote: (amount: string) =>
      `${amount}-ന് ഇതുവരെ ഭാഗമില്ല. ഒരു ഭാഗം കൂട്ടൂ.`,
    floorWarning: (daily: string, floor: string) =>
      `ഇത് ദിവസം ചെലവിന് ${daily} മാത്രമേ നൽകൂ — നിങ്ങളുടെ ${floor}/ദിവസം പരിധിക്ക് താഴെയാണ്.`,
    quickPresets: 'പെട്ടെന്നുള്ള പ്രീസെറ്റുകൾ',
    tightBudget: 'ടൈറ്റ് ബജറ്റ്',
    zeroTitle: 'ഓരോ രൂപയ്ക്കും ഒരു ജോലി നൽകൂ',
    leftToPlan: 'പ്ലാൻ ചെയ്യാൻ ബാക്കി',
    everyRupeeHasJob: 'ഓരോ രൂപയ്ക്കും ജോലിയുണ്ട്',
    ofAmount: (amount: string) => `${amount}-ൽ`,
    addJob: 'ഒരു ജോലി ചേർക്കൂ',
    jobIdeas: 'ആശയങ്ങൾ: കോഴ്സ്, അടിയന്തരം, പുറത്ത് ഭക്ഷണം, കുടുംബം, ഫോൺ.',
    jobName: 'ജോലിയുടെ പേര്',
    jobAmount: 'തുക',
    jobKind: 'ഈ പണം എന്തിന്',
    tooMuch: 'പ്ലാൻ ചെയ്യാൻ ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതലാണ്.',
    readyTitle: 'നിങ്ങളുടെ പ്ലാൻ തയ്യാർ',
    readySubtitle: (month: string) => `${month} · ഇന്ന് തുടങ്ങുന്നു`,
    safeToSpendToday: 'ഇന്ന് സുരക്ഷിതമായി ചെലവാക്കാം',
    forDays: (amount: string, days: number) => `${days} ദിവസത്തേക്ക് ${amount}`,
    goHome: 'ഹോമിലേക്ക്',
    rules: {
      r50: {
        name: '50·30·20',
        about:
          'പകുതി ആവശ്യങ്ങൾക്ക്, മൂന്നിലൊന്ന് ആഗ്രഹങ്ങൾക്ക്, അഞ്ചിലൊന്ന് സമ്പാദ്യം.',
        suits:
          'കുടുംബങ്ങൾക്ക്, ആവശ്യവും ആഗ്രഹവും വേറിട്ട് കാണാൻ ആഗ്രഹിക്കുന്നവർക്ക്.',
        tradeoff:
          'മറ്റ് പ്ലാനുകളെക്കാൾ സമ്പാദ്യം കുറവ്, പക്ഷേ ചെലവ് ഏറ്റവും സൗകര്യപ്രദം.',
      },
      r75: {
        name: '75·15·10',
        about: 'മുക്കാൽ ഭാഗം ചെലവിന്, 15% നിക്ഷേപം, 10% സമ്പാദ്യം.',
        suits: 'ആദ്യ ജോലി അല്ലെങ്കിൽ സ്ഥിരമായ ശമ്പളം.',
        tradeoff: 'തുടങ്ങാൻ എളുപ്പം, പക്ഷേ ലക്ഷ്യങ്ങൾ പതുക്കെ നിറയും.',
      },
      r80: {
        name: '80·20',
        about: 'രണ്ട് ബക്കറ്റ് മാത്രം: ചെലവും സമ്പാദ്യവും.',
        suits: 'വിദ്യാർത്ഥികൾക്കും പെൻഷൻ വാങ്ങുന്നവർക്കും, ലളിതമാണ് പ്രധാനം.',
        tradeoff: 'നിക്ഷേപം ഇല്ല, അതിനാൽ പണം വളരുന്നില്ല.',
      },
      jars: {
        name: '6 ജാറുകൾ',
        about:
          'ആറ് ജാറുകൾ: ആവശ്യങ്ങൾ, വിനോദം, പഠനം, സമ്പാദ്യം, നിക്ഷേപം, ദാനം.',
        suits: 'പഠനവും ദാനവും ബാക്കിയാവുന്നതല്ല, പ്ലാൻ ചെയ്യണം എന്നുള്ളവർക്ക്.',
        tradeoff: 'മൂന്നിന് പകരം ആറ് ബക്കറ്റുകൾ ശ്രദ്ധിക്കണം.',
      },
      custom: {
        name: 'സ്വന്തം',
        about:
          'ചെലവ്, നിക്ഷേപം, സമ്പാദ്യം എന്നിവയ്ക്ക് നിങ്ങളുടെ സ്വന്തം ശതമാനം.',
        suits: 'ലക്ഷ്യവും തീയതിയും ഉള്ളവർക്ക്, കണക്ക് അതിനൊത്ത് വരണം.',
        tradeoff:
          'നിങ്ങൾ തീരുമാനിക്കുന്നു, അതിനാൽ നിങ്ങൾ നോക്കണം: ഭാഗങ്ങൾ 100% ആകണം.',
      },
      zero: {
        name: 'സീറോ-ബേസ്ഡ്',
        about: '₹0 ബാക്കിയാകുന്നതുവരെ ഓരോ രൂപയ്ക്കും ഒരു ജോലി നൽകുന്നു.',
        suits:
          'എല്ലാ മാസവും വ്യത്യാസപ്പെടുന്ന ഫ്രീലാൻസ് അല്ലെങ്കിൽ ബിസിനസ് വരവ്.',
        tradeoff:
          'ഏറ്റവും കൂടുതൽ നിയന്ത്രണം, പണം വരുമ്പോൾ ഏറ്റവും കൂടുതൽ ചെയ്യാനും.',
      },
    },
    buckets: {
      Spend: 'ചെലവ്',
      Invest: 'നിക്ഷേപം',
      Save: 'സമ്പാദ്യം',
      Needs: 'ആവശ്യങ്ങൾ',
      Wants: 'ആഗ്രഹങ്ങൾ',
      Savings: 'സമ്പാദ്യം',
      Necessities: 'അത്യാവശ്യങ്ങൾ',
      Play: 'വിനോദം',
      Education: 'പഠനം',
      'Long-term savings': 'ദീർഘകാല സമ്പാദ്യം',
      'Financial freedom': 'സാമ്പത്തിക സ്വാതന്ത്ര്യം',
      Give: 'ദാനം',
    } as Record<string, string>,
    kinds: {
      spend: 'ചെലവിന്',
      invest: 'നിക്ഷേപത്തിന്',
      save: 'സമ്പാദ്യത്തിന്',
    },
  },

  goalRoadmap: {
    openButton: 'മാസവഴിയുള്ള പ്ലാൻ കാണൂ',
    title: 'ലക്ഷ്യങ്ങളുടെ മാസവഴി പ്ലാൻ',
    subtitle: (target: string, actualSaved: string) =>
      `ലക്ഷ്യം ${target} · യഥാർത്ഥ സമ്പാദ്യം ${actualSaved} (മാറ്റമില്ല)`,
    projectedBadge:
      'പ്രതീക്ഷിക്കുന്ന കണക്കുമാത്രം — യഥാർത്ഥ സമ്പാദ്യ ബാലൻസ് മാറില്ല, PayPlan പണം മാറ്റുകയുമില്ല.',
    priorityFirst:
      'മുൻഗണന #1: മാസത്തിലെ ലക്ഷ്യ സമ്പാദ്യം ആദ്യം ലഭിക്കുന്നത് ഇതിനാണ്.',
    priorityOrder: (rank: number, higherNames: string) =>
      `മുൻഗണന #${rank}: മുകളിലുള്ള ലക്ഷ്യങ്ങൾ (${higherNames}) പൂർത്തിയായ ശേഷമാണ് ഇതിലേക്ക് തുക വരുന്നത്.`,
    assumptionsTitle: 'കണക്കാക്കൽ മാനദണ്ഡങ്ങൾ',
    assumptionRate: (rate: string) => `മാസ വിഹിതം: ${rate}.`,
    assumptionVaryingRate: (first: string, later: string) =>
      `മാസ വിഹിതം: ഈ മാസം ${first}, തുടർന്ന് മാസം ${later}.`,
    assumptionInvestCounts:
      'Save, Invest ബക്കറ്റുകൾ രണ്ടും ലക്ഷ്യങ്ങളിലേക്ക് എണ്ണുന്നു.',
    assumptionSaveOnly: 'Save ബക്കറ്റ് മാത്രമാണ് ലക്ഷ്യങ്ങളിലേക്ക് എണ്ണുന്നത്.',
    assumptionFirstCycleFull:
      'ആദ്യ സൈക്കിൾ ശേഷി അറിയാത്തതിനാൽ പൂർണ്ണ ആദ്യ-മാസ സമ്പാദ്യമാണ് കണക്കാക്കുന്നത്.',
    assumptionFirstCycleFunded: (amount: string) =>
      `ഈ സൈക്കിളിലെ ബാക്കി ലക്ഷ്യ വിഹിതം: ${amount} (നിങ്ങൾ നൽകിയ ബാലൻസ് പ്രകാരം).`,
    assumptionCycleAdjusted:
      'ഈ മാസം നിങ്ങൾ സ്ഥിരീകരിച്ച ശമ്പള തുക അനുസരിച്ചാണ് കണക്കാക്കിയത്.',
    assumptionTargetRule:
      'ലക്ഷ്യം പൂർത്തിയാക്കുന്ന വിഹിതം വരുന്ന മാസമാണ് തയ്യാറാകുന്ന തീയതി (പരമാവധി 50 വർഷം).',
    loading: 'മാസവഴിയുള്ള ലക്ഷ്യ പ്ലാൻ തയ്യാറാക്കുന്നു…',
    failed: 'ഇപ്പോൾ ലക്ഷ്യ പ്ലാൻ കണക്കാക്കാനായില്ല.',
    alreadyDone:
      'യഥാർത്ഥ സമ്പാദ്യത്തിൽ ഇതിനകം ലക്ഷ്യം തികഞ്ഞു — ₹0 കൂടുതൽ വേണ്ട.',
    noSavingsNote:
      'മാസം ₹0 ആയതിനാൽ 50 വർഷത്തിനുള്ളിൽ ലക്ഷ്യം എത്തുന്ന തീയതി കണക്കാക്കാനാകില്ല.',
    horizonNote: (shown: number, total: number) =>
      `ആകെ ${total} മാസങ്ങളിൽ ആദ്യ ${shown} മാസം കാണിക്കുന്നു (50 വർഷ പരിധി എത്തി).`,
    showingMonths: (shown: number, total: number) =>
      `പ്രതീക്ഷിക്കുന്ന ${total} മാസങ്ങളിൽ ആദ്യ ${shown} മാസം കാണിക്കുന്നു.`,
    showAllMonths: 'എല്ലാ മാസങ്ങളും കാണിക്കൂ',
    monthPool: (pool: string) => `ആകെ തുക ${pool}`,
    opening: (amount: string) => `പ്രതീക്ഷിത തുടക്കം: ${amount}`,
    contribution: (amount: string) => `പ്ലാൻ വിഹിതം: +${amount}`,
    closing: (amount: string) => `പ്രതീക്ഷിത ബാക്കി: ${amount}`,
    remaining: (amount: string) => `ഇനി വേണ്ടത്: ${amount}`,
    unallocated: (amount: string) => `ലക്ഷ്യങ്ങൾക്ക് ശേഷം ബാക്കി: ${amount}`,
    filledHigher: 'ഇതിൽ ₹0 — മുൻഗണന കൂടിയ ലക്ഷ്യങ്ങളിലേക്ക് ആദ്യം തുക പോയി.',
  },
  goalCheck: {
    title: 'ലക്ഷ്യ തീയതി പരിശോധന',
    onTrackBadge: 'ശരിയായ പാതയിൽ',
    needsMoreBadge: (gap: string) => `മാസം +${gap} വേണം`,
    floorBadge: 'ദിവസ പരിധി',
    thisPlanLabel: 'നിലവിലെ പ്ലാൻ',
    neededLabel: (target: string) => `വേണ്ടത് · ${target}`,
    perMonth: (amount: string) => `${amount}/മാസം`,
    readyNote: (ready: string) => `${ready}-ന് തയ്യാറാകും`,
    dailyNote: (daily: string) => `ദിവസം ${daily}`,
    noStandardNote: 'സാധാരണ നിയമങ്ങളൊന്നും ഈ തീയതിയിൽ എത്തില്ല.',
    onTrack: (goal: string, target: string, ready: string) =>
      `${goal} — ${target}-ലേക്കുള്ള പ്ലാൻ ശരിയായ പാതയിലാണ് (${ready}-ന് തയ്യാറാകും).`,
    shortStandard: (
      goal: string,
      target: string,
      needed: string,
      current: string,
    ) =>
      `${target}-ഓടെ ${goal} നേടാൻ മാസം ${needed} വേണം; ഈ പ്ലാനിൽ ${current} മാത്രമേ ലക്ഷ്യങ്ങളിലേക്ക് പോകുന്നുള്ളൂ.`,
    suggestStandard: (
      rule: string,
      daily: string,
      target: string,
      readyNow: string,
    ) =>
      `${readyNow}-ന് പകരം ${target}-ൽ എത്താൻ ${rule} (${daily}/ദിവസം) തിരഞ്ഞെടുക്കാം.`,
    switchTo: (rule: string) => `${rule}-ലേക്ക് മാറൂ`,
    shortCustom: (
      goal: string,
      target: string,
      needed: string,
      current: string,
    ) =>
      `${target}-ഓടെ ${goal} നേടാൻ മാസം ${needed} വേണം (ഇപ്പോൾ ${current}); സാധാരണ നിയമങ്ങളൊന്നും ഇതിന് തികയില്ല.`,
    suggestCustom: (
      approx: string,
      daily: string,
      target: string,
      readyNow: string,
    ) =>
      `${readyNow}-ന് പകരം ${target}-ൽ എത്താൻ കസ്റ്റം ${approx} (${daily}/ദിവസം) ഉപയോഗിക്കാം.`,
    applyCustom: (approx: string) => `കസ്റ്റം ${approx} ഉപയോഗിക്കൂ`,
    editCustom: 'കസ്റ്റമിൽ മാറ്റൂ',
    floorTitle: (goal: string, target: string, floor: string) =>
      `${floor}/ദിവസം പരിധി കാത്ത് ${target}-ൽ ${goal} എത്താൻ കഴിയില്ല`,
    floorBody: (floor: string, readyNow: string) =>
      `ഇതിലും വേഗത്തിലുള്ള പ്ലാൻ നിങ്ങളുടെ ${floor}/ദിവസം കുറഞ്ഞ ചെലവ് പരിധിയിൽ താഴെ പോകും. ഈ പ്ലാനിൽ ഇത് ${readyNow}-ന് തയ്യാറാകും. അല്ലെങ്കിൽ ലക്ഷ്യ തീയതിയോ തുകയോ മാറ്റാം.`,
    floorUnreachable: (floor: string) =>
      `വേഗത്തിലുള്ള വിഭജനം നിങ്ങളുടെ ${floor}/ദിവസം പരിധിയിൽ താഴെ പോകും. തീയതി നീട്ടാനോ തുക കുറയ്ക്കാനോ ലക്ഷ്യം എഡിറ്റ് ചെയ്യൂ.`,
    editGoal: 'ലക്ഷ്യം എഡിറ്റ് ചെയ്യൂ',
    keepCurrent: 'ഈ പ്ലാൻ മതി',
    keptNote: (goal: string, readyNow: string) =>
      `ഈ പ്ലാൻ തുടരുന്നു — ${goal} ${readyNow}-ന് തയ്യാറാകും.`,
  },

  change: {
    title: 'പ്ലാൻ മാറ്റൂ',
    fromTo: (from: string, to: string) => `${from} → ${to}`,
    changeTo: 'ഈ പ്ലാനിലേക്ക് മാറ്റൂ',
    openChange: 'പ്ലാൻ മാറ്റൂ',
    whenTitle: 'എപ്പോൾ മുതൽ?',
    now: 'ഇപ്പോൾ തന്നെ',
    nextMonth: (date: string) => `അടുത്ത മാസം (${date})`,
    pickMonth: 'ഒരു മാസം തിരഞ്ഞെടുക്കൂ',
    nowNotAllowed:
      'ഇപ്പോൾ തന്നെ മാറ്റാൻ രണ്ടും ശതമാന പ്ലാനുകളാകണം, ഈ മാസം തീർന്നിട്ടുമുണ്ടാകരുത്. പകരം ഒരു മാസം തിരഞ്ഞെടുക്കൂ.',
    beforeAfter: 'മുമ്പ് → ശേഷം',
    spendLeftNow: 'ഈ മാസം ചെലവിന് ബാക്കി',
    spendMonth: 'മാസം ചെലവിന്',
    safeDaily: 'ദിവസം സുരക്ഷിതമായി ചെലവാക്കാം',
    row: (before: string, after: string) => `${before} → ${after}`,
    moved: (kind: string, amount: string) => `${kind}: ${amount}`,
    restOfMonth:
      'ഈ മാസത്തെ ബാക്കി ദിവസങ്ങൾക്ക് മാത്രം. ചെലവാക്കിയ പണം അതുപോലെ നിൽക്കും.',
    overLimit: (amount: string) =>
      `ഈ മാസത്തെ ചെലവുകൾ പുതിയ പരിധിയേക്കാൾ ${amount} കൂടുതലാണ്. അത്രയും അധികച്ചെലവായി കാണിക്കും.`,
    goalDates: 'ലക്ഷ്യ തീയതികൾ',
    startsOn: (date: string) => `${date} മുതൽ.`,
    replaces: (date: string) =>
      `${date}-ലേക്ക് സേവ് ചെയ്ത മാറ്റത്തിന് പകരമാണിത്.`,
    nothingYet: 'Apply അമർത്തുന്നതുവരെ ഒന്നും മാറില്ല.',
    apply: 'Apply',
    failed: 'മാറ്റം കണക്കാക്കാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കൂ.',
    notSaved: 'മാറ്റം സേവ് ചെയ്യാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കൂ.',
    scheduledTitle: 'പ്ലാൻ മാറ്റം സേവ് ചെയ്തു',
    scheduledBody: (rule: string, date: string) => `${rule} ${date} മുതൽ.`,
    edit: 'മാറ്റൂ',
    cancelChange: 'മാറ്റം റദ്ദാക്കൂ',
    cancelled: 'മാറ്റം റദ്ദാക്കി. നിങ്ങളുടെ പ്ലാൻ തുടരും.',
    history: 'പ്ലാൻ ചരിത്രം',
    historyRow: (rule: string, date: string) => `${rule}, ${date} മുതൽ`,
    reasons: {
      onboarding: 'ആദ്യ പ്ലാൻ',
      mid_month: 'ഇപ്പോൾ തന്നെ മാറ്റി',
      next_month: 'അടുത്ത മാസം മുതൽ',
      future_month: 'പിന്നീടുള്ള മാസം മുതൽ',
      goal_fix: 'ലക്ഷ്യത്തിലെത്താൻ മാറ്റി',
      cancel: 'ഷെഡ്യൂൾ ചെയ്ത മാറ്റം റദ്ദാക്കി',
    },
  },

  ask: {
    title: 'PayPlan-നോട് ചോദിക്കൂ',
    open: 'ചോദിക്കൂ',
    intro:
      'നിങ്ങളുടെ പ്ലാനിനെക്കുറിച്ച് ചോദിക്കൂ. എല്ലാ തുകയും ഈ ഫോണിൽ നിങ്ങളുടെ പ്ലാനിൽ നിന്ന് കണക്കാക്കുന്നതാണ്.',
    placeholder: 'ചോദ്യം ടൈപ്പ് ചെയ്യൂ, ഉദാ. “Can I afford ₹1,200 today?”',
    send: 'ചോദിക്കൂ',
    you: 'നിങ്ങൾ',
    loading: 'പ്ലാൻ തയ്യാറാക്കുന്നു…',
    note: 'PayPlan നിക്ഷേപ, നികുതി, നിയമ ഉപദേശങ്ങൾ നൽകില്ല.',
    starters: {
      'limit.today': 'ഇന്ന് എത്ര ചെലവാക്കാം?',
      'afford.today': (amount: string) => `ഇന്ന് ${amount} ചെലവാക്കാമോ?`,
      'afford.one_off': (amount: string) => `${amount}-ന്റെ ഫോൺ വാങ്ങാമോ?`,
      'limit.week': 'ഈ ആഴ്ച എത്ര ബാക്കിയുണ്ട്?',
      'review.month_to_date': 'ഈ മാസം എത്ര ചെലവായി?',
      'bucket.left': 'Spend-ൽ എത്ര ബാക്കിയുണ്ട്?',
      'goal.ready_date': (goal: string) => `${goal} എപ്പോൾ തയ്യാറാകും?`,
      'goal.remaining': (goal: string) => `${goal}-ന് ഇനി എത്ര വേണം?`,
      'bill.next_due': 'അടുത്ത ബിൽ എപ്പോഴാണ്?',
      'cycle.payday': 'ശമ്പളം എപ്പോൾ വരും?',
      more: {
        saved: 'ഈ മാസം എത്ര സേവ് ചെയ്തു?',
        billsTotal: 'ഈ മാസം ബില്ലുകൾ എത്ര?',
      },
      'goal.any': 'എന്റെ ലക്ഷ്യം',
    },
    verdict: { ok: 'ശരി', tight: 'ഞെരുക്കം', not_now: 'ഇപ്പോൾ വേണ്ട' },
    afford: {
      ok: (price: string) => `ശരി, ${price} നിങ്ങളുടെ പ്ലാനിൽ ഒതുങ്ങും.`,
      tight: (price: string) =>
        `വാങ്ങാം, പക്ഷേ ${price} മാസത്തിന്റെ ബാക്കി ദിവസങ്ങൾ ഞെരുക്കമാക്കും.`,
      not_now: (price: string) =>
        `ഇപ്പോൾ വേണ്ട: ${price} Spend-ൽ ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതലാണ്.`,
      daily: (before: string, after: string) =>
        `ദിവസം ചെലവാക്കാവുന്നത്: ${before} → ${after}`,
      week: (amount: string, days: number) =>
        days === 7
          ? `ശേഷം അടുത്ത 7 ദിവസത്തേക്ക്: ${amount}`
          : `ശേഷം അവസാന ${days} ദിവസത്തേക്ക്: ${amount}`,
      spendLeftAfter: (amount: string) => `ശേഷം Spend-ൽ ബാക്കി: ${amount}`,
      fundedLimitNote: (cap: string) =>
        `നിങ്ങൾ നൽകിയ ബാലൻസ് പ്രകാരം (${cap} ബില്ലും സമ്പാദ്യവും കഴിഞ്ഞു ബാക്കി).`,
      overBy: (amount: string) =>
        `Spend-ൽ ബാക്കിയുള്ളതിനേക്കാൾ ${amount} കൂടുതൽ.`,
      fund: (perMonth: string, months: number) =>
        `പകരം ഇതിനായി സേവ് ചെയ്യാം: ${months} മാസം, മാസം ${perMonth}, ലക്ഷ്യങ്ങളുടെ പണത്തിൽ നിന്ന്.`,
      shift: (goal: string, before: string, after: string) =>
        `${goal} ${before}-ൽ നിന്ന് ${after}-ലേക്ക് മാറും.`,
      noShift: 'ലക്ഷ്യങ്ങളുടെ തീയതികൾ മാറില്ല.',
    },
    today: (daily: string) => `ഇന്ന് ${daily} ചെലവാക്കാം.`,
    todayDetail: (days: number) =>
      `ഈ മാസം ബാക്കിയുള്ള ${days} ദിവസത്തേക്ക് Spend തുല്യമായി നിൽക്കും.`,
    week: (amount: string, days: number) =>
      days === 7
        ? `അടുത്ത 7 ദിവസത്തേക്ക് ${amount} സുരക്ഷിതമാണ്.`
        : `ഈ മാസത്തെ അവസാന ${days} ദിവസത്തേക്ക് ${amount} ബാക്കി.`,
    monthToDate: (spent: string, plan: string) =>
      `ഈ മാസം ${plan} Spend-ൽ ${spent} ചെലവായി.`,
    monthToDatePercent: (percent: number) => `പ്ലാനിന്റെ ${percent}%.`,
    spendLeft: (amount: string) => `Spend-ൽ ${amount} ബാക്കിയുണ്ട്.`,
    spendLeftDays: (days: number) => `ഈ മാസം ഇനി ${days} ദിവസം.`,
    goalDate: (goal: string, month: string) =>
      `${goal} ${month}-ഓടെ തയ്യാറാകും.`,
    goalReached: (goal: string) => `${goal} ഇതിനകം എത്തി.`,
    goalUnreachable: (goal: string) =>
      `ഇപ്പോൾ പ്ലാൻ മാറ്റിവയ്ക്കുന്ന തുകകൊണ്ട് ${goal} എത്താനാവില്ല.`,
    goalPerMonth: (amount: string) =>
      `നിങ്ങളുടെ പ്ലാൻ മാസം ${amount} ലക്ഷ്യങ്ങളിലേക്ക് അയയ്ക്കുന്നു.`,
    goalLeft: (amount: string, goal: string) =>
      `${goal}-ന് ഇനി ${amount} വേണം.`,
    goalLeftMonths: (months: number, month: string) =>
      `ഇപ്പോഴത്തെ രീതിയിൽ ഏകദേശം ${months} മാസം (${month}).`,
    noGoal: 'ഇതുവരെ ലക്ഷ്യങ്ങളില്ല. Home-ൽ നിന്ന് ചേർക്കൂ.',
    bill: (name: string, day: string) => `${name} അടയ്ക്കേണ്ടത് ${day}-ന്.`,
    billAmount: (amount: string, days: number) =>
      days === 0
        ? `${amount}, ഇന്ന്.`
        : days === 1
        ? `${amount}, നാളെ.`
        : `${amount}, ${days} ദിവസത്തിനുള്ളിൽ.`,
    noBill: 'പ്ലാനിൽ സ്ഥിരച്ചെലവുകളില്ല.',
    payday: (day: string) => `അടുത്ത മാസം ${day}-ന് ശമ്പളത്തോടെ തുടങ്ങും.`,
    paydayDays: (days: number) =>
      days === 0
        ? 'അത് ഇന്നാണ്.'
        : days === 1
        ? 'അത് നാളെയാണ്.'
        : `ഇനി ${days} ദിവസം.`,
    refuse:
      'നിക്ഷേപം, നികുതി, വായ്പ, നിയമ കാര്യങ്ങളിൽ സഹായിക്കാനാവില്ല. രജിസ്റ്റർ ചെയ്ത ഉപദേഷ്ടാവിനോട് ചോദിക്കൂ. പ്ലാൻ മാസം എത്ര ഒഴിവാക്കുന്നു എന്ന് പറയാം.',
    unknown: 'അതിന് ഇപ്പോൾ ഉത്തരമില്ല. ഈ ചോദ്യങ്ങളിൽ ഒന്ന് ശ്രമിക്കൂ:',
    failed: 'തുകകൾ കണക്കാക്കാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    recurring: {
      ok: (perDay: string, days: number, total: string) =>
        `ശരി: ${days} ദിവസം ദിവസം ${perDay} എന്നാൽ ${total}, ഇത് ഒതുങ്ങും.`,
      tight: (perDay: string, days: number, total: string) =>
        `പറ്റും: ${days} ദിവസം ദിവസം ${perDay} എന്നാൽ ${total}, പക്ഷേ മാസം ഞെരുക്കമാകും.`,
      not_now: (perDay: string, days: number, total: string) =>
        `ഇപ്പോൾ വേണ്ട: ${days} ദിവസം ദിവസം ${perDay} എന്നാൽ ${total}, Spend-ൽ ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതൽ.`,
    },
    newEmi: (amount: string, before: string, after: string) =>
      `${amount} EMI വന്നാൽ മാസത്തെ Spend ${before}-ൽ നിന്ന് ${after} ആകും.`,
    dailyChange: (before: string, after: string) =>
      `ദിവസം ചെലവാക്കാവുന്നത്: ${before} → ${after}`,
    dailyMonthChange: (before: string, after: string) =>
      `മുഴുവൻ മാസത്തിൽ ദിവസം: ${before} → ${after}`,
    streakNone: (limit: string) =>
      `ഇന്നലെ ${limit} കടന്നു, അതുകൊണ്ട് ഇന്ന് മുതൽ വീണ്ടും തുടങ്ങാം.`,
    spendMonthChange: (before: string, after: string) =>
      `മാസത്തെ Spend: ${before} → ${after}`,
    addCostLater:
      'ഒന്നും സേവ് ചെയ്തിട്ടില്ല. തുടങ്ങുമ്പോൾ Home-ൽ നിന്ന് സ്ഥിരച്ചെലവായി ചേർക്കൂ.',
    topUp: {
      ok: (amount: string, goal: string) =>
        `ശരി, ഇന്ന് ${goal}-ലേക്ക് ${amount} ഇടാം.`,
      tight: (amount: string, goal: string) =>
        `${goal}-ലേക്ക് ${amount} ഇടാം, പക്ഷേ മാസം ഞെരുക്കമാകും.`,
      not_now: (amount: string, goal: string) =>
        `ഇപ്പോൾ വേണ്ട: ${goal}-ന് ${amount} Spend-ൽ ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതലാണ്.`,
    },
    yesterday: (total: string) => `ഇന്നലെ ${total} ചെലവായി.`,
    yesterdayNone: 'ഇന്നലെ ഒന്നും ചെലവായില്ല.',
    item: (amount: string, name: string) => `${amount} · ${name}`,
    category: (amount: string, category: string) =>
      `ഈ മാസം ${category}-ന് ${amount}.`,
    categoryLast: (amount: string) => `കഴിഞ്ഞ മാസം: ${amount}.`,
    saved: (total: string) => `ഈ മാസം ${total} മാറ്റിവച്ചു.`,
    savedParts: (invest: string, save: string) =>
      `Invest ${invest} + Save ${save}`,
    savedTaken: (amount: string) => `അതിൽ നിന്ന് ${amount} ചെലവാക്കി.`,
    noInvest: 'നിങ്ങളുടെ പ്ലാനിൽ Invest ബക്കറ്റില്ല.',
    investOnTrack: (amount: string) =>
      `ശരി, Invest ശരിയായ വഴിയിലാണ്: ${amount} മുഴുവൻ ഉണ്ട്.`,
    investOff: (actual: string, target: string, percent: number) =>
      `ഈ മാസം Invest-ൽ ${target}-ൽ ${actual} ഉണ്ട് (${percent}%).`,
    fixedDue: (total: string) =>
      `ഈ മാസം ഇതുവരെ ${total} സ്ഥിരച്ചെലവുകൾ അടയ്ക്കേണ്ടിയിരുന്നു.`,
    fixedDueNone: 'ഈ മാസം ഇതുവരെ ഒരു സ്ഥിരച്ചെലവും വന്നിട്ടില്ല.',
    fixedDueNote: 'അടയ്ക്കേണ്ടത് PayPlan കാണും, അടച്ചത് കാണില്ല.',
    billsTotal: (total: string) => `സ്ഥിരച്ചെലവുകൾ മാസം ${total}.`,
    billLine: (name: string, amount: string, day: number) =>
      `${name} ${amount} · ${day}-ാം തീയതി`,
    whatIfRate: (amount: string) => `മാസം ${amount} കൂടുതൽ സേവ് ചെയ്താൽ:`,
    goalsSame: 'ലക്ഷ്യങ്ങളുടെ തീയതികൾ മാറില്ല.',
    whatIfDate: {
      on_track: (goal: string, month: string) =>
        `ശരി, ${goal} ${month}-ഓടെ എത്തും.`,
      needs: (goal: string, month: string, needed: string, now: string) =>
        `${month}-ഓടെ ${goal} വേണമെങ്കിൽ മാസം ${needed} വേണം (ഇപ്പോൾ ${now}).`,
      standard_rule: (rule: string) => `${rule} റൂൾ അവിടെ എത്തിക്കും.`,
      custom_split: (split: string, daily: string) =>
        `≈ ${split} കസ്റ്റം വിഭജനം അവിടെ എത്തിക്കും, ദിവസം ${daily}.`,
      later_date: (month: string) =>
        `സുരക്ഷിതമായ ഒരു പ്ലാനും ആ മാസം എത്തില്ല. ഇപ്പോഴത്തെ പ്ലാനിൽ ${month}-ഓടെ.`,
    },
    emergencyFull: (amount: string) => `എമർജൻസി ഫണ്ട് നിറഞ്ഞു: ${amount}.`,
    emergency: (saved: string, target: string, percent: number) =>
      `എമർജൻസി ഫണ്ട്: ${target}-ൽ ${saved} (${percent}%).`,
    emergencyMonths: (months: number) =>
      `അത് ${months} മാസത്തെ സ്ഥിരച്ചെലവുകൾക്ക് മതി.`,
    daysLeft: (days: number, day: string) =>
      days === 0
        ? `ശമ്പളം ഇന്നാണ്, ${day}.`
        : `${day}-ലെ ശമ്പളത്തിന് ഇനി ${days} ദിവസം.`,
    lastMonth: (month: string, spent: string, plan: string, percent: number) =>
      `${month}-ൽ ${plan}-ൽ ${spent} ചെലവായി (${percent}%).`,
    lastMonthLeft: (amount: string) => `${amount} ബാക്കി വന്നു.`,
    lastMonthOver: (amount: string) => `${amount} കൂടുതൽ ചെലവായി.`,
    lastMonthTop: (category: string, amount: string) =>
      `ഏറ്റവും കൂടുതൽ: ${category} ${amount}.`,
    noLastMonth: 'ഇതുവരെ ഒരു മാസവും കഴിഞ്ഞിട്ടില്ല.',
    streak: (days: number, limit: string) =>
      `തുടർച്ചയായി ${days} ദിവസം ദിവസം ${limit}-ൽ താഴെ.`,
    streakBest: (days: number) => `ഈ മാസത്തെ മികച്ചത്: ${days} ദിവസം.`,
    subscriptions: 'ഇവ ആവർത്തിക്കുന്ന പേയ്മെന്റുകൾ പോലെ തോന്നുന്നു:',
    noSubscriptions: 'ആവർത്തിക്കുന്ന പേയ്മെന്റുകൾ ഇതുവരെ കണ്ടില്ല.',
    whatIfRule: (rule: string, before: string, after: string) =>
      `${rule}-ൽ മാസത്തെ Spend ${before} → ${after} ആകും.`,
    needsApply: 'Change plan-ൽ Apply തൊടുന്നതുവരെ ഒന്നും മാറില്ല.',
    whatIfFixed: (name: string, to: string, from: string) =>
      `${name} ${from}-ന് പകരം ${to} ആയാൽ:`,
    editCostLater: 'Home-ൽ നിന്ന് മാറ്റുന്നതുവരെ ഒന്നും മാറില്ല.',
    lateSalary: (days: number, late: string, now: string) =>
      `ശമ്പളം ${days} ദിവസം വൈകിയാൽ ദിവസം ${now}-ന് പകരം ${late} ചെലവാക്കൂ.`,
    lateSalaryGoals: 'ശമ്പളം വന്നാൽ ലക്ഷ്യങ്ങളുടെ തീയതികൾ മാറില്ല.',
    overBy: (amount: string) => `അതെ: Spend ${amount} കൂടുതലായി.`,
    overTight: (left: string, daily: string) =>
      `കൂടിയിട്ടില്ല, പക്ഷേ ഞെരുക്കം: ${left} ബാക്കി, ദിവസം ${daily}.`,
    overNo: (left: string, daily: string) =>
      `ഇല്ല, പ്ലാനിനുള്ളിലാണ്: ${left} ബാക്കി, ദിവസം ${daily}.`,
    overTaken: (amount: string, bucket: string) =>
      `${bucket}-ൽ നിന്ന് ${amount} എടുത്തു.`,
    zeroPlan:
      'അതിന് ശതമാന പ്ലാൻ വേണം. നിങ്ങളുടേത് സീറോ-ബേസ്ഡ് ആണ്, Change plan ഉപയോഗിക്കൂ.',
    fixedTooBig: 'സ്ഥിരച്ചെലവുകൾക്ക് ശേഷം വരുമാനത്തിന് അത് താങ്ങാനാവില്ല.',
    noCost: 'ആ സ്ഥിരച്ചെലവ് പ്ലാനിൽ കണ്ടില്ല.',
    unknownRule:
      'ഈ റൂളുകളിൽ ഒന്ന് ശ്രമിക്കൂ: 50-30-20, 75-15-10, 80-20, 6 jars.',
    style: 'മറുപടി രീതി',
    styles: { pro: 'Pro', buddy: 'Buddy' },
    voice: 'പറയൂ',
    listening: 'കേൾക്കുന്നു…',
    listeningHint: 'നിങ്ങളുടെ പ്ലാനിനെക്കുറിച്ച് ചോദിക്കൂ.',
    voiceFailed: 'ഈ ഫോണിൽ ശബ്ദം ലഭ്യമല്ല. ടൈപ്പ് ചെയ്യൂ.',
    readAloud: 'ഉറക്കെ വായിക്കൂ',
    templatesTitle: 'ചോദ്യ മാതൃകകൾ',
    templatesButton: 'മാതൃകകൾ',
    chips: {
      wait: 'കാത്തിരിക്കാം',
      buy: 'എന്നാലും വാങ്ങാം',
      more: 'കൂടുതൽ',
      change: 'പ്ലാൻ മാറ്റൂ',
    },
    waited: 'ശരി, ഒന്നും ചേർത്തില്ല. പ്ലാൻ അതുപോലെ തുടരും.',
    bought: (amount: string, left: string, daily: string) =>
      `${amount} Spend-ൽ ചേർത്തു. ${left} ബാക്കി, ദിവസം ${daily}.`,
    notSaved: 'ചെലവ് ചേർക്കാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
  },

  askBuddy: {
    afford: {
      ok: (price: string) => `പൊളിക്ക്! ${price} ഒക്കെ.`,
      tight: (price: string) =>
        `${price} പറ്റും, പക്ഷേ പിന്നെ ഇച്ചിരി ടൈറ്റ് ആകും.`,
      not_now: (price: string) =>
        `ഒന്ന് നിൽക്ക്, ${price} ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതലാ.`,
    },
    today: (daily: string) => `ഇന്ന് ${daily} അടിച്ചുപൊളിക്കാം!`,
    week: (amount: string, days: number) =>
      days === 7
        ? `അടുത്ത 7 ദിവസത്തേക്ക് ${amount}. സെറ്റാ.`
        : `അവസാന ${days} ദിവസത്തേക്ക് ${amount}. പതുക്കെ.`,
    spendLeft: (amount: string) => `Spend-ൽ ഇനിയും ${amount} ഉണ്ട്.`,
    goalDate: (goal: string, month: string) => `${goal}? ${month}-ഓടെ റെഡി!`,
    payday: (day: string) => `ശമ്പളം ${day}-ന് വരും. പിടിച്ചുനിൽക്ക്!`,
    refuse:
      'നിക്ഷേപം, ടാക്സ്, ലോൺ ഒന്നും എന്റെ ഏരിയ അല്ല. രജിസ്റ്റർ ചെയ്ത അഡ്വൈസറോട് ചോദിക്ക്. പ്ലാൻ മാസം എത്ര ഫ്രീ ആക്കുന്നു എന്ന് ഞാൻ പറയാം!',
    unknown: 'അത് മനസ്സിലായില്ല. ഇതിലൊന്ന് നോക്ക്:',
    waited: 'നല്ല തീരുമാനം. ഒന്നും ചേർത്തില്ല.',
    bought: (amount: string, left: string, daily: string) =>
      `ശരി! ${amount} ചേർത്തു. ${left} ബാക്കി, ദിവസം ${daily}.`,
    overNo: (left: string, daily: string) =>
      `ഇല്ലെടാ, എല്ലാം ഓക്കെ: ${left} ബാക്കി, ദിവസം ${daily}.`,
  },

  monthEnd: {
    title: (month: string) => `നിങ്ങളുടെ ${month} അവലോകനം`,
    spentOfPlan: (spent: string, plan: string, percent: number) =>
      `${plan}-ൽ ${spent} ചെലവാക്കി (${percent}%)`,
    leftOver: (amount: string) => `${amount} ബാക്കി`,
    overBy: (amount: string) => `ചെലവ് പ്ലാനിനേക്കാൾ ${amount} കൂടുതൽ`,
    toGoals: (amount: string) =>
      `നിങ്ങളുടെ പ്ലാൻ മാസം ${amount} ലക്ഷ്യങ്ങളിലേക്ക് അയയ്ക്കുന്നു.`,
    whereItWent: 'പണം പോയ വഴി',
    noSpends: 'ഈ മാസം ചെലവുകളൊന്നും ചേർത്തില്ല.',
    other: 'മറ്റുള്ളവ',
    goalDates: 'ലക്ഷ്യ തീയതികൾ',
    tipTitle: 'അടുത്ത മാസത്തേക്ക് ഒരു ആശയം',
    tips: {
      over: 'പ്ലാനിനേക്കാൾ കൂടുതൽ ചെലവായി. ഏറ്റവും വലിയ വിഭാഗം ശ്രദ്ധിക്കൂ, അല്ലെങ്കിൽ കൂടുതൽ ചെലവുള്ള പ്ലാൻ നോക്കൂ.',
      under:
        'പ്ലാനിനേക്കാൾ വളരെ കുറച്ചേ ചെലവായുള്ളൂ. പ്ലാൻ മാറ്റി ലക്ഷ്യങ്ങളിലേക്ക് കൂടുതൽ അയയ്ക്കാം.',
      onTrack: 'കൃത്യം പ്ലാൻ പോലെ. ഇതുപോലെ തുടരൂ.',
    },
    rolloverTitle: 'ബാക്കി പണം എവിടേക്ക്?',
    toSave: 'Save (നിർദ്ദേശിക്കുന്നത്)',
    toNextSpend: 'അടുത്ത മാസത്തെ ചെലവിലേക്ക്',
    toGoal: (amount: string, goal: string) =>
      `${amount} ${goal}-ലേക്ക് ചേർക്കും.`,
    toSaveOnly: (amount: string) => `${amount} Save-ലേക്ക് പോകും.`,
    savedAfterConfirm: (amount: string, goal: string) =>
      `മാറ്റിവെച്ചതായി സ്ഥിരീകരിച്ചാൽ ${amount} ${goal}-ലേക്ക് ചേർക്കും.`,
    confirmSetAside: (amount: string, goal: string) =>
      `${goal}-നായി ${amount} ഞാൻ പുറത്ത് മാറ്റിവെച്ചു`,
    confirmHint:
      'PayPlan കണക്ക് മാത്രമേ സൂക്ഷിക്കൂ — നിങ്ങളുടെ ബാങ്ക്/UPI ആപ്പിൽ ഈ തുക മാറ്റിയെങ്കിൽ മാത്രം ഇത് ടിക്ക് ചെയ്യൂ. അല്ലെങ്കിൽ രേഖപ്പെടുത്തിയ ലക്ഷ്യ ബാലൻസ് മാറാതെ മാസം അവസാനിക്കും.',
    overTargetNote: (amount: string, goal: string) =>
      `${amount}, ${goal} ലക്ഷ്യത്തിൽ ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതലാണ്. ഇവിടെ സ്ഥിരീകരിക്കാതെ ക്ലോസ് ചെയ്ത് Goal details-ൽ നിന്ന് അനുവദനീയമായ തുക ചേർക്കാം.`,
    toNext: (amount: string) => `അടുത്ത മാസത്തെ ചെലവ് ${amount} കൂടും.`,
    nothingToRoll: 'ഒന്നും ബാക്കിയില്ല, അതിനാൽ ഒന്നും മാറ്റാനില്ല.',
    close: 'മാസം അവസാനിപ്പിക്കൂ',
    share: 'ഒരു കാർഡ് ഷെയർ ചെയ്യൂ (തുകകളില്ലാതെ)',
    shareReport: 'മാസ റിപ്പോർട്ട് (PDF)',
    shareVia: 'ഷെയർ ചെയ്യാൻ',
    shareFailed: 'ഷെയർ ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക.',
    cardTitle: (month: string) => `PayPlan-നൊപ്പം എന്റെ ${month}`,
    cardLine: 'ചെലവ് പ്ലാനിൽ നിന്ന് ഉപയോഗിച്ചു',
    cardGoal: (goal: string, when: string) => `${goal}: ${when}`,
    cardFooter: 'PayPlan · ശമ്പളം പ്ലാൻ ചെയ്യൂ',
    report: {
      title: (month: string) => `PayPlan റിപ്പോർട്ട് · ${month}`,
      dates: (from: string, to: string) => `${from} മുതൽ ${to} വരെ`,
      summary: 'ചുരുക്കം',
      spendPlan: 'ചെലവ് പ്ലാൻ',
      spent: 'ചെലവാക്കിയത്',
      left: 'ബാക്കി',
      over: 'പ്ലാനിനേക്കാൾ കൂടുതൽ',
      percent: 'ഉപയോഗിച്ച ചെലവ് പ്ലാൻ',
      toGoals: 'ഓരോ മാസവും ലക്ഷ്യങ്ങളിലേക്ക്',
      footer:
        'നിങ്ങളുടെ ഫോണിൽ PayPlan ഉണ്ടാക്കിയത്. ഇതിൽ നിങ്ങളുടെ തുകകളുണ്ട്: വിശ്വസിക്കുന്നവരുമായി മാത്രം ഷെയർ ചെയ്യുക.',
    },
    shareText: (month: string, percent: number) =>
      `PayPlan-നൊപ്പം എന്റെ ${month}: ചെലവ് പ്ലാനിന്റെ ${percent}% ചെലവാക്കി.`,
    goalsRecorded: (recorded: string, planned: string, missed: string) =>
      `ഈ സൈക്കിളിൽ ലക്ഷ്യങ്ങൾക്കായി ചേർത്തത്: ${planned}-ൽ ${recorded} (${missed} കുറവ്)`,
    goalsRecordedExact: (recorded: string, planned: string) =>
      `ഈ സൈക്കിളിൽ ലക്ഷ്യങ്ങൾക്കായി ചേർത്തത്: ${planned}-ൽ ${recorded}`,
    historyQualifiedSalary:
      'ഈ സൈക്കിളിൽ സ്ഥിരീകരിച്ച ശമ്പളം ഉപയോഗിച്ചു; പഴയ ബിൽ മാറ്റങ്ങൾ സൂക്ഷിക്കാത്തതിനാൽ സ്ഥിര ചെലവുകൾ ഇപ്പോഴത്തെ പട്ടികയിൽ നിന്നാണ്.',
    historyQualifiedCurrent:
      'മുൻ സൈക്കിളിലെ വരുമാനവും സ്ഥിര ചെലവ് ചരിത്രവും വേറെ സൂക്ഷിക്കാത്തതിനാൽ ഇപ്പോഴത്തെ ക്രമീകരണങ്ങളാണ് പ്ലാൻ തുകയ്ക്ക് ഉപയോഗിച്ചത്.',
    alreadyClosed: 'ഈ മാസം ഇതിനകം അവസാനിപ്പിച്ചു.',
    none: 'ഒരു മാസവും ഇതുവരെ തീർന്നിട്ടില്ല.',
    failed: 'അവലോകനം കണക്കാക്കാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കൂ.',
    notSaved: 'മാസം അവസാനിപ്പിക്കാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കൂ.',
    reviewReady: (month: string) => `നിങ്ങളുടെ ${month} അവലോകനം തയ്യാർ`,
    openReview: 'അവലോകനം കാണൂ',
  },

  calendar: {
    title: 'ബില്ലുകളും ശമ്പള ദിവസങ്ങളും',
    streak: (days: number) =>
      `ഈ മാസത്തിൽ തുടർച്ചയായി ചെലവ് രേഖപ്പെടുത്തിയത് · ${days} ദിവസം`,
    previous: 'മുൻ മാസം',
    next: 'അടുത്ത മാസം',
    payday: 'ശമ്പള ദിവസം',
    bill: 'ബിൽ അടയ്‌ക്കേണ്ട ദിവസം',
    nextUp: (label: string, date: string, amount: string, kindLabel: string) =>
      `അടുത്തത്: ${label} · ${amount} (${date} · ${kindLabel})`,
    dueStatusNote:
      'പട്ടികപ്പെടുത്തിയ തീയതി മാത്രമാണ് — ബിൽ അടച്ചാൽ സ്വയം രേഖപ്പെടുത്തുക.',
    empty: 'ഈ മാസം ബില്ലുകളോ ശമ്പള ദിവസങ്ങളോ ഇല്ല.',
  },
  home: {
    hello: 'നമസ്കാരം',
    helloName: (name: string) => `നമസ്കാരം, ${name}`,
    profile: 'പ്രൊഫൈൽ',
    askNamePrompt: 'പേര് ചേർക്കൂ',
    profileTitle: 'നിങ്ങളുടെ പ്രൊഫൈൽ',
    nameLabel: 'നിങ്ങളുടെ പേര്',
    namePlaceholder: 'പേര് നൽകൂ',
    saveName: 'പേര് സേവ് ചെയ്യൂ',
    ageLabel: 'പ്രായപരിധി',
    occupationLabel: 'തൊഴിൽ',
    notSet: 'സെറ്റ് ചെയ്തിട്ടില്ല',
    dashboard: 'ഹോം',
    planTab: 'പ്ലാൻ',
    goalsTab: 'ലക്ഷ്യങ്ങൾ',
    buckets: 'നിങ്ങളുടെ ബക്കറ്റുകൾ',
    activity: 'ഇടപാടുകൾ',
    affordCheck: 'ചെലവാക്കാമോ?',
    safeToday: 'ഇന്ന് സുരക്ഷിതമായി ചെലവാക്കാം',
    spendLeft: (left: string, total: string) =>
      `ചെലവിനുള്ള ${total}-ൽ ${left} ബാക്കി`,
    daysLeft: (days: number) => `${days} ദിവസം ബാക്കി`,
    addSpend: 'ഒരു ചെലവ് ചേർക്കൂ',
    addByVoice: 'ശബ്ദത്തിലൂടെ ചേർക്കൂ',
    listening: 'കേൾക്കുന്നു… “ചായയ്ക്ക് 30 രൂപ” എന്നപോലെ പറയൂ',
    voiceSheetTitle: 'കേൾക്കുന്നു…',
    voiceSpeakNow: 'ഇപ്പോൾ പറയൂ…',
    voiceDone: 'പറഞ്ഞത് ഉപയോഗിക്കൂ',
    voiceMissed: 'കേട്ടില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യൂ.',
    voiceAuto: 'ഓട്ടോ',
    voiceExample:
      '“ചായയ്ക്ക് 30 രൂപ”, “Spent 200 on tea”, അല്ലെങ്കിൽ “चाय 30 रुपये” എന്നു പറയൂ.',
    voiceErrors: {
      language:
        'ഫോണിന് ഭാഷ തിരിച്ചറിയാനായില്ല. വോയിസ് ക്രമീകരണങ്ങൾ പരിശോധിക്കുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.',
      permission_denied:
        'PayPlan-ന് മൈക്രോഫോൺ അനുമതി ഓൺ അല്ല. സംസാരിക്കാൻ മൈക്രോഫോൺ അനുമതി നൽകൂ.',
      no_speech: 'കേട്ടില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യൂ.',
      network:
        'വോയിസിന് ഇന്റർനെറ്റ് അല്ലെങ്കിൽ ഫോൺ സെറ്റിങ്സിൽ ഓഫ്‌ലൈൻ സ്പീച്ച് പായ്ക്ക് വേണം.',
      unavailable: 'ശബ്ദ തിരിച്ചറിയൽ ഇപ്പോൾ ലഭ്യമല്ല. ടൈപ്പ് ചെയ്യൂ.',
    },
    voiceOpenSettings: 'ഫോൺ സെറ്റിങ്സ് തുറക്കുക',
    voiceCheck: 'കേട്ടത് ശരിയാണോ എന്ന് നോക്കി ചേർക്കൂ അമർത്തൂ.',
    addSpendHint: 'പണമായോ മറ്റെവിടെയെങ്കിലുമോ കൊടുത്തോ? ഇവിടെ ചേർക്കൂ.',
    amount: 'തുക',
    whatFor: 'എന്തിന് (ഐച്ഛികം)',
    add: 'ചെലവ് ചേർക്കൂ',
    fromBucket: 'ഏതിൽ നിന്ന്',
    paymentMethod: 'പേയ്‌മെന്റ് രീതി',
    paymentMethods: {
      cash: 'ക്യാഷ്',
      upi: 'UPI',
      credit_card: 'ക്രെഡിറ്റ് കാർഡ്',
    },
    estimatedLabel: 'പ്ലാൻ അനുസരിച്ചുള്ള ഏകദേശ കണക്ക്',
    overspentBanner: (amount: string) =>
      `ഈ മാസത്തെ Spend പരിധി ${amount} കവിഞ്ഞു — സുരക്ഷിത ചെലവ് ₹0 ആണ്.`,
    availableMoney: {
      cta: 'കയ്യിലുള്ള പണം അപ്ഡേറ്റ് ചെയ്യൂ',
      onboardingOffer: 'കയ്യിലുള്ള പണം ചേർക്കാം (ഐച്ഛികം)',
      onboardingNote:
        'മാസത്തിന്റെ പകുതിയിലാണോ അല്ലെങ്കിൽ ബാങ്ക്/ക്യാഷ് ബാലൻസ് അറിയാമോ? ബില്ലുകളും സമ്പാദ്യവും കഴിഞ്ഞ് ചെലവാക്കാൻ എത്രയുണ്ടെന്ന് കാണാം — അല്ലെങ്കിൽ ഒഴിവാക്കാം.',
      title: 'കയ്യിലുള്ള പണം അപ്ഡേറ്റ് ചെയ്യൂ',
      subtitle:
        'നിങ്ങൾ നൽകുന്ന കണക്ക് മാത്രം (ബാങ്കുമായി നേരിട്ട് ബന്ധിപ്പിച്ചിട്ടില്ല). PayPlan പണം മാറ്റില്ല.',
      balanceLabel: 'ഇപ്പോൾ ചെലവാക്കാവുന്ന ബാലൻസ് (₹)',
      balanceHint:
        '₹0 ആണെങ്കിൽ 0 നൽകൂ. ഏകദേശ പ്ലാൻ കണക്കിൽ തുടരാൻ Skip അമർത്തൂ.',
      scopeLabel: 'ഈ തുകയിൽ ഉൾപ്പെടുന്നത്',
      scopes: {
        bank_plus_cash: 'ബാങ്ക് + ക്യാഷ്',
        bank_only: 'ബാങ്ക് മാത്രം',
        cash_only: 'ക്യാഷ് മാത്രം',
      },
      incomeLabel: 'ഈ മാസത്തെ ശമ്പളം / വരവ്',
      incomeStates: {
        received: 'ഈ ബാലൻസിൽ ഇതിനകം വന്നു',
        partial: 'ഭാഗം 1 വന്നു (ബാക്കി വരാനുണ്ട്)',
        unreceived: 'ഇതുവരെ വന്നിട്ടില്ല',
      },
      billsLabel: 'ഈ മാസം അടയ്ക്കാനുള്ള ബില്ലുകൾ',
      billsHint:
        'ഇനിയും അടയ്ക്കാനുള്ള ബില്ലുകൾ തിരഞ്ഞെടുക്കൂ — അവ ചെലവിന് എടുക്കാതെ സൂക്ഷിക്കും.',
      unpaidLabel: 'ഈ ബാലൻസിൽ അടയ്ക്കാനുള്ള ബില്ലുകൾ (₹)',
      periodicLabel: 'വാർഷിക/മറ്റ് ബിൽ കരുതൽ തുക (₹, ഐച്ഛികം)',
      savedInScopeLabel: 'ഈ ബാലൻസിൽ ഉള്ള പഴയ ലക്ഷ്യ സമ്പാദ്യം (₹, ഐച്ഛികം)',
      goalCommitLabel: 'ഈ മാസത്തെ ബാക്കി ലക്ഷ്യ സമ്പാദ്യം മാറ്റിവെക്കണോ?',
      goalCommitIncluded: 'അതെ, സമ്പാദ്യം സംരക്ഷിക്കൂ',
      goalCommitOutside: 'ഇത് പുറത്ത് മാറ്റിവെച്ചിട്ടുണ്ട്',
      goalCommitAmountLabel: 'ഈ മാസത്തെ ബാക്കി സമ്പാദ്യം (₹)',
      previewTitle: 'മുമ്പ് → ശേഷം സുരക്ഷിത ചെലവ്',
      previewEstimated: (daily: string, left: string) =>
        `പ്ലാൻ കണക്ക്: ${daily}/ദിവസം (${left} ബാക്കി)`,
      previewFunded: (daily: string, left: string) =>
        `നൽകിയ ബാലൻസ് പ്രകാരം: ${daily}/ദിവസം (${left} ബാക്കി)`,
      apply: 'ബാലൻസ് ചെക്ക് സേവ് ചെയ്യൂ',
      skip: 'ഒഴിവാക്കുക (ഏകദേശ കണക്ക്)',
      clear: 'ഏകദേശ കണക്കിലേക്ക് മടങ്ങൂ',
      invalidBalance: 'ശരിയായ തുക നൽകൂ (0 അല്ലെങ്കിൽ അതിൽ കൂടുതൽ).',
      saveFailed: 'ബാലൻസ് ചെക്ക് സേവ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
      provenance: (balance: string, scope: string, date: string) =>
        `${date}-ലെ ${balance} ചെക്ക് പ്രകാരം (${scope}) — നിങ്ങൾ നൽകിയത്`,
      cappedByFunded: (cap: string) =>
        `ബില്ലും സമ്പാദ്യവും കഴിഞ്ഞുള്ള ബാലൻസ് (${cap}) പ്രകാരം പരിമിതപ്പെടുത്തി`,
      cappedByBudget: (budget: string) =>
        `മാസത്തെ Spend ബജറ്റ് (${budget} ബാക്കി) പ്രകാരം പരിമിതപ്പെടുത്തി`,
      extraCushion: (cushion: string) =>
        `അക്കൗണ്ടിൽ അധികമുള്ള ${cushion} മാറ്റിവെക്കാതെ തുടരുന്നു`,
      staleAge: (days: number) =>
        `ബാലൻസ് ചെക്ക് ${days} ദിവസം പഴയതാണ് — കൃത്യതയ്ക്കായി അപ്ഡേറ്റ് ചെയ്യൂ.`,
      staleSms: (count: number) =>
        `${count} സ്ഥിരീകരിക്കാത്ത ബാങ്ക് SMS കാത്തിരിക്കുന്നു — ബാലൻസ് കൃത്യമാകാൻ അവ പരിശോധിക്കൂ.`,
      unreceivedWarning:
        'ശമ്പളം ഇതുവരെ വന്നിട്ടില്ല — വരാനിരിക്കുന്ന ശമ്പളം കയ്യിലുള്ള പണമായി എണ്ണില്ല.',
      unpaidBillsTitle: (count: number, total: string) =>
        `സംരക്ഷിച്ച അടയ്ക്കാനുള്ള ബില്ലുകൾ: ${count} (${total})`,
      markBillPaid: 'അടച്ചു',
      alreadyInSnapshotToggle: 'അവസാന ബാലൻസ് ചെക്കിന് മുമ്പ് ചെലവാക്കിയത്',
    },
    category: 'വിഭാഗം',
    categories: {
      food: 'ഭക്ഷണം',
      travel: 'യാത്ര',
      shopping: 'ഷോപ്പിംഗ്',
      bills: 'ബില്ലുകൾ',
      health: 'ആരോഗ്യം',
      other: 'മറ്റുള്ളവ',
    },
    notSaved: 'ഈ ചെലവ് സേവ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    salaryEarly: (date: string) =>
      `അടുത്ത ശമ്പളം ${date}-ന് ആണ്. അത് ഇതിനകം വന്നോ?`,
    salaryLate: (date: string) =>
      `ശമ്പളം ഇതുവരെ കണ്ടില്ല (${date}-ന് വരേണ്ടത്). അത് വരുന്നതുവരെ ഈ മാസം തുടരും.`,
    startMonth: 'ശമ്പളം വന്നു: പുതിയ മാസം തുടങ്ങൂ',
    startFailed: 'പുതിയ മാസം തുടങ്ങാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    adjustSalary: 'ഈ മാസത്തെ ശമ്പളം മാറ്റൂ',
    salaryConfirmTitle: 'ഈ മാസത്തെ ശമ്പളം സ്ഥിരീകരിക്കൂ',
    salaryConfirmSubtitle: (expected: string) =>
      `സാധാരണ ശമ്പളം: ${expected} (മാറില്ല)`,
    salaryActualLabel: 'ലഭിച്ച തുക (₹)',
    salaryApply: 'മാസം തുടങ്ങൂ',
    salaryUpdate: 'ഈ മാസം അപ്ഡേറ്റ് ചെയ്യൂ',
    salaryExactNote: (toPlan: string) =>
      `സാധാരണ ശമ്പളവുമായി യോജിക്കുന്നു. ${toPlan} നിങ്ങളുടെ പ്ലാൻ പ്രകാരം വിഭജിക്കുന്നു.`,
    salaryLowerTitle: (shortBy: string) =>
      `സാധാരണ ശമ്പളത്തേക്കാൾ ${shortBy} കുറവ്`,
    salaryLowerNote: (actual: string, toPlan: string) =>
      `ശമ്പളം രണ്ട് ഭാഗമായിട്ടാണ് വരുന്നതെങ്കിൽ ബാക്കിക്കായി കാത്തിരിക്കാം. അല്ലെങ്കിൽ ${actual} ഉപയോഗിച്ച് തുടങ്ങാം (${toPlan} പ്ലാൻ ചെയ്യാൻ). സാധാരണ ശമ്പളം മാറില്ല.`,
    salaryWaitRest: (shortBy: string) =>
      `ബാക്കിക്കായി കാത്തിരിക്കൂ (${shortBy} ബാക്കി)`,
    salaryStartPart: 'വന്ന തുക ഉപയോഗിച്ച് തുടങ്ങൂ',
    salaryExtraTitle: (extra: string) =>
      `സാധാരണ ശമ്പളത്തേക്കാൾ ${extra} കൂടുതൽ`,
    salaryExtraPrompt: 'അധിക തുക എവിടെ പോകണം?',
    salaryBonusChoices: {
      goals: 'ലക്ഷ്യങ്ങൾ (Save)',
      spend: 'ചെലവ് (Spend)',
      ignore: 'ഒഴിവാക്കുക',
    },
    salarySpendRow: (amount: string, daily: string) =>
      `ചെലവ് വിഹിതം: ${amount} (ദിവസം ${daily})`,
    salaryInvestRow: (amount: string) => `നിക്ഷേപ വിഹിതം: ${amount}`,
    salarySaveRow: (amount: string) => `സമ്പാദ്യ വിഹിതം: ${amount}`,
    salaryGoalsTotal: (amount: string) =>
      `ലക്ഷ്യങ്ങളിലേക്ക് (Invest + Save): ${amount}`,
    salaryIgnoreNote: (extra: string) =>
      `${extra} നിങ്ങളുടെ മാസ പ്ലാനിന് പുറത്ത് മാറ്റിവെക്കുന്നു.`,
    salaryShortfallTitle: (gap: string) => `സ്ഥിര ചെലവുകൾക്ക് ${gap} കുറവ്`,
    salaryShortfallBody: (actual: string, fixed: string, gap: string) =>
      `ഈ മാസത്തെ വരുമാനം (${actual}) നിങ്ങളുടെ ${fixed} സ്ഥിര ചെലവുകളേക്കാൾ ${gap} കുറവാണ്. PayPlan ഒരിക്കലും പണം മാറ്റുകയോ ബില്ലുകൾ അടച്ചതായി കാണിക്കുകയോ ഇല്ല — കുറവുള്ള ${gap} സ്വന്തം സമ്പാദ്യത്തിൽ നിന്ന് കണ്ടെത്തുക, ചെലവ് കുറയ്ക്കുക, അല്ലെങ്കിൽ വരുമാനം മാറ്റുക.`,
    salaryShortfallRunning: (gap: string) =>
      `സ്ഥിര ചെലവുകൾ ഈ മാസത്തെ വരുമാനത്തേക്കാൾ ${gap} കൂടുതലാണ്. PayPlan-ന് പുറത്തുള്ള നിങ്ങളുടെ സമ്പാദ്യത്തിൽ നിന്ന് ${gap} കണ്ടെത്തുക — PayPlan പണം മാറ്റില്ല.`,
    salaryEditFixed: 'സ്ഥിര ചെലവുകൾ മാറ്റൂ',
    salaryEditIncome: 'വരുമാനം മാറ്റൂ',
    salaryUseSavings: 'സ്വന്തം സമ്പാദ്യം ഉപയോഗിക്കൂ',
    salarySavingsNote:
      'കുറവ് സ്വന്തം സമ്പാദ്യത്തിൽ നിന്ന് കണ്ടെത്തുമ്പോൾ ഈ മാസം ദിവസം ₹0 പരിധിയിൽ നടക്കും.',
    remove: 'നീക്കം ചെയ്യൂ',
    removeLabel: (what: string, amount: string) =>
      `${what}, ${amount} നീക്കം ചെയ്യൂ`,
    verdict: {
      ok: 'നിങ്ങളുടെ പ്ലാനിൽ ഒതുങ്ങും.',
      tight: 'ഞെരുക്കം: ഇന്നത്തെ സുരക്ഷിത തുക നിങ്ങളുടെ പരിധിക്ക് താഴെയാകും.',
      not_now: 'ഈ മാസം ചെലവിന് ബാക്കിയുള്ളതിനേക്കാൾ കൂടുതൽ.',
    },
    dailyChange: (before: string, after: string) =>
      `ഇന്ന് സുരക്ഷിതമായി ചെലവാക്കാം: ${before} → ${after}`,
    recent: 'അടുത്തിടെയുള്ള ചെലവുകൾ',
    noSpends:
      'ഇതുവരെ ചെലവുകളില്ല. ഒന്ന് ചേർത്ത് നിങ്ങളുടെ ദിവസം എങ്ങനെ മാറുന്നു എന്ന് കാണൂ.',
    cashWalletTitle: 'ക്യാഷ് വാലറ്റ്',
    cashWalletLeft: (left: string) => `കയ്യിൽ ${left} ക്യാഷ് ബാക്കി`,
    cashWalletSummary: (atm: string, spent: string) =>
      `ATM-ൽ നിന്ന് ${atm} · ക്യാഷ് ചെലവ് ${spent}`,
    cashWalletSpend: '+ ക്യാഷ് ചെലവ്',
    yourPlan: 'നിങ്ങളുടെ പ്ലാൻ',
    yourGoals: 'നിങ്ങളുടെ ലക്ഷ്യങ്ങൾ',
    settings: 'ക്രമീകരണങ്ങൾ',
    failed: 'നിങ്ങളുടെ പ്ലാൻ ലോഡ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
    retry: 'വീണ്ടും ശ്രമിക്കൂ',
    finishSetup: 'സെറ്റപ്പ് പൂർത്തിയാക്കൂ',
    setupItems: {
      about_you: 'നിങ്ങളെക്കുറിച്ച് പറയൂ',
      goals: 'ഒരു ലക്ഷ്യം ചേർക്കൂ',
    },
  },
  dataUnavailable: {
    title: 'ഈ ഫോണിൽ നിങ്ങളുടെ ഡാറ്റ തുറക്കാൻ PayPlan-ന് കഴിയുന്നില്ല',
    body: 'നിങ്ങളുടെ ഡാറ്റ ഈ ഫോണിൽ പൂട്ടിയാണ് സൂക്ഷിച്ചിരിക്കുന്നത്, ഇപ്പോൾ അത് തുറക്കാനായില്ല. ഒന്നും എവിടേക്കും അയച്ചിട്ടില്ല, ഒന്നും മായ്ച്ചിട്ടുമില്ല.',
    retry: 'വീണ്ടും ശ്രമിക്കുക',
  },

  localData: {
    excel: 'Excel ഫയൽ എക്‌സ്‌പോർട്ട് ചെയ്യുക',
    excelHint:
      'Excel ഫയലിൽ വിവരങ്ങൾ ആറ് ഷീറ്റുകളിൽ കാണാം. CSV ഫയലിൽ എല്ലാം ഒറ്റ പട്ടികയിലാണ്.',
    title: 'നിങ്ങളുടെ ഡാറ്റ',
    export: 'CSV എക്‌സ്‌പോർട്ട് ചെയ്യുക',
    privacy:
      'എൻക്രിപ്റ്റ് ചെയ്യാത്ത ഈ ഫയലിൽ എല്ലാ ചെലവുകളും വരുമാന സ്രോതസ്സുകളും സ്ഥിരച്ചെലവുകളും ലക്ഷ്യങ്ങളും ഇപ്പോഴത്തെ മാസക്കണക്കും സമീപകാല സ്കാൻ പേ വിവരങ്ങളും ഉണ്ടാകും. വിശ്വസനീയമായ ഇടം തിരഞ്ഞെടുക്കുക.',
    share: 'എവിടെ സൂക്ഷിക്കണം',
    erase: 'ഈ ഫോണിലെ ഡാറ്റ മായ്ക്കുക',
    warning:
      'ഈ ഫോണിലെ പ്ലാൻ, ചെലവുകൾ, സൂക്ഷിച്ച ബിൽ ചിത്രങ്ങൾ, ഓർമ്മപ്പെടുത്തലുകൾ, ക്രമീകരണങ്ങൾ എന്നിവ എന്നേക്കുമായി മായും. പങ്കിട്ട പകർപ്പുകൾ, ഗാലറിയിലെ ചിത്രങ്ങൾ, ഓൺലൈൻ അക്കൗണ്ട് എന്നിവ തുടരും. ഇത് പഴയപടിയാക്കാൻ കഴിയില്ല.',
    confirmErase: 'മായ്ക്കുക',
    exportFailed: 'പങ്കിടാനായില്ല. വീണ്ടും ശ്രമിക്കുക.',
    exportIncomplete:
      'സംരക്ഷിച്ച എല്ലാ വിവരങ്ങളും ലോഡ് ചെയ്യാനാകാത്തതിനാൽ അപൂർണ്ണമായ ഫയൽ പങ്കിടുന്നത് നിർത്തി.',
    eraseFailed:
      'ചില വിവരങ്ങൾ ശേഷിച്ചേക്കാം. ആപ്പ് ഉപയോഗിക്കുന്നതിന് മുമ്പ് വീണ്ടും മായ്ക്കാൻ ശ്രമിക്കുക.',
  },
  settings: {
    title: 'സെറ്റിങ്സ്',
    open: 'സെറ്റിങ്സ്',
    appearance: 'ദൃശ്യരൂപം (തീം)',
    themes: {
      system: 'ഫോൺ തീം',
      light: 'ലൈറ്റ്',
      dark: 'ഡാർക്ക്',
    },
    language: 'ഭാഷ',
    font: 'ഫോണ്ട്',
    setupSection: 'പ്ലാനും ഓൺബോർഡിംഗ് സെറ്റപ്പും',
    setupBody: 'വരുമാനം, സ്ഥിര ചെലവുകൾ, ലക്ഷ്യങ്ങൾ, പരിധി, ഫോണ്ട്',
    setupSubtitle: 'ഓൺബോർഡിംഗിൽ നൽകിയ വിവരങ്ങളെല്ലാം ഒരിടത്ത് മാറ്റാം.',
    planSection: 'നിങ്ങളുടെ പ്ലാൻ',
    incomes: 'വരുമാനം',
    incomesBody: 'ശമ്പളവും മറ്റ് വരുമാനവും ചേർക്കുകയോ മാറ്റുകയോ ചെയ്യൂ.',
    fixedCosts: 'സ്ഥിര ചെലവുകൾ',
    fixedCostsBody:
      'വാടക, EMI, മാസ ബില്ലുകൾ എന്നിവ ചേർക്കുകയോ മാറ്റുകയോ ചെയ്യൂ.',
    goals: 'ലക്ഷ്യം',
    goalsBody:
      'നിങ്ങളുടെ ലക്ഷ്യവും എമർജൻസി ഫണ്ടും മാറ്റൂ (v1-ൽ എമർജൻസി ഫണ്ട് + 1 ലക്ഷ്യം).',
    dailyFloor: 'ദിവസേന കുറഞ്ഞ ചെലവ് പരിധി',
    dailyFloorBody: (amount: string) =>
      `ദിവസം ${amount} — ആപ്പ് നിർദ്ദേശിക്കുന്ന പ്ലാനുകൾ ഇതിൽ താഴെ പോകില്ല.`,
    dailyFloorHint:
      'ദിവസേന ചെലവഴിക്കാനുള്ള തുക ഈ പരിധിയിൽ താഴെ പോകുന്ന പ്ലാനുകൾ PayPlan നിർദ്ദേശിക്കില്ല.',
    dailyFloorInput: 'ദിവസം കുറഞ്ഞത് ചെലവിന് വേണ്ടത്',
    dailyFloorReset: 'ഡിഫോൾട്ട് (₹200) ഉപയോഗിക്കൂ',
    dailyFloorSave: 'പരിധി സേവ് ചെയ്യൂ',
    dailyFloorInvalid: '0 അല്ലെങ്കിൽ ശരിയായ രൂപ തുക നൽകൂ.',
    securitySection: 'സ്വകാര്യതയും സുരക്ഷയും',
    appLock: 'ആപ്പ് ലോക്ക്',
    appLockBody:
      'PayPlan തുറക്കുമ്പോൾ വിരലടയാളം, മുഖം അല്ലെങ്കിൽ ഫോണിന്റെ PIN ചോദിക്കും.',
    appLockPrivacyNote:
      'ആപ്പ് ലോക്ക് ഓണായിരിക്കുമ്പോൾ സ്ക്രീൻഷോട്ടുകളും റീസന്റ് ആപ്പ് പ്രിവ്യൂകളും സ്വയം തടയും.',
    noScreenLock: 'ആദ്യം ഫോണിൽ ഒരു സ്ക്രീൻ ലോക്ക് സെറ്റ് ചെയ്യുക.',
    needsScreenLockBody:
      'ആപ്പ് ലോക്ക് ഫോണിന്റെ സ്വന്തം വിരലടയാളം, മുഖം അല്ലെങ്കിൽ PIN ആണ് ഉപയോഗിക്കുന്നത്. ഫോണിന്റെ സെറ്റിങ്സിൽ ഒരു സ്ക്രീൻ ലോക്ക് സെറ്റ് ചെയ്ത ശേഷം തിരികെ വന്ന് ആപ്പ് ലോക്ക് ഓൺ ചെയ്യുക.',
    openSecuritySettings: 'സെറ്റിങ്സ് തുറക്കുക',
    notNow: 'ഇപ്പോൾ വേണ്ട',
    confirmTitle: 'ഇത് നിങ്ങളാണെന്ന് ഉറപ്പാക്കുക',
  },

  alerts: {
    title: 'അലേർട്ടുകൾ',
    settingsRow: 'അലേർട്ടുകൾ',
    settingsRowBody:
      'ചെലവ് പരിധി, ശമ്പള ദിവസം, ബില്ലുകൾ, ആഴ്ചയിലെ ചുരുക്കം, നിശബ്ദ സമയം.',
    intro:
      'അലേർട്ടുകൾ ഈ ഫോണിൽ വച്ചാണ് തയ്യാറാക്കുന്നത്. ഒന്നും സെർവറിലേക്ക് അയക്കില്ല.',
    limits: 'Spend 80%, 100% ഉപയോഗിച്ചു',
    limitsBody:
      'മാസത്തിൽ ഒരിക്കൽ വീതം: Spend 80% എത്തുമ്പോഴും മുഴുവൻ തീരുമ്പോഴും.',
    salary: 'ശമ്പള ദിവസം',
    salaryRowBody:
      'ശമ്പള ദിവസം രാത്രി 8 മണിക്ക്, ശമ്പളം ഇതുവരെ കണ്ടില്ലെങ്കിൽ.',
    bills: 'ബില്ലുകളുടെ അവസാന തീയതി',
    billsBody:
      'മാസംതോറുമുള്ള സ്ഥിരച്ചെലവിന്റെ തീയതിക്ക് തലേന്ന് രാവിലെ 9 മണിക്ക്.',
    weekly: 'ആഴ്ചയിലെ ചുരുക്കം',
    weeklyRowBody:
      'ഞായറാഴ്ച വൈകിട്ട് 7 മണിക്ക്: ഈ ആഴ്ച ചെലവാക്കിയതും ബാക്കിയുള്ളതും.',
    quiet: 'നിശബ്ദ സമയം',
    quietBody:
      'ഈ സമയത്ത് അലേർട്ടുകൾ വരില്ല. ആ സമയത്തുള്ളവ നിശബ്ദ സമയം കഴിഞ്ഞ് വരും.',
    from: 'മുതൽ',
    to: 'വരെ',
    earlier: 'അര മണിക്കൂർ നേരത്തെ',
    later: 'അര മണിക്കൂർ വൈകി',
    am: 'AM',
    pm: 'PM',
    notAllowed:
      'PayPlan-ന് നോട്ടിഫിക്കേഷനുകൾ ഓഫാണ്, അതിനാൽ അലേർട്ടുകൾ കാണിക്കാനാവില്ല.',
    allow: 'നോട്ടിഫിക്കേഷനുകൾ അനുവദിക്കുക',
    limit80Title: 'Spend 80% ഉപയോഗിച്ചു',
    limit80Body: (left: string, daily: string) =>
      `ഈ മാസം ${left} ബാക്കി, ദിവസം ${daily}.`,
    limit100Title: 'Spend മുഴുവൻ ഉപയോഗിച്ചു',
    limit100Body:
      'ഈ മാസത്തെ Spend മുഴുവൻ ഉപയോഗിച്ചു. പ്ലാൻ കാണാൻ PayPlan തുറക്കുക.',
    salaryTitle: 'ഇന്ന് ശമ്പള ദിവസം',
    salaryBody:
      'ശമ്പളം ഇതുവരെ കണ്ടില്ല. വന്നാൽ പുതിയ മാസം തുടങ്ങാൻ PayPlan തുറക്കുക.',
    billTitle: (name: string) => `${name} നാളെ അടയ്ക്കണം`,
    billBody: (amount: string, day: string) => `${day}-ന് ${amount} അടയ്ക്കണം.`,
    weeklyTitle: 'നിങ്ങളുടെ ആഴ്ച',
    weeklyBody: (spent: string, left: string, daily: string) =>
      `ഈ ആഴ്ച ${spent} ചെലവാക്കി. ${left} ബാക്കി, ദിവസം ${daily}.`,
    smsUnsortedTitle: 'തരംതിരിക്കാത്ത ബാങ്ക് SMS ഉണ്ട്',
    smsUnsortedBody:
      'ഒരു കണക്കും വിട്ടുപോകാതിരിക്കാൻ തരംതിരിക്കാത്ത ബാങ്ക് SMS-കൾ പരിശോധിക്കൂ.',
    lowFundedTitle: 'ബില്ലുകൾക്കുള്ള പണം കുറവാണ്',
    lowFundedBody: (unpaid: string) =>
      `നൽകിയ ബാലൻസ് സംരക്ഷിച്ച ${unpaid} ബില്ലുകൾക്കും സമ്പാദ്യത്തിനും തികയുന്നില്ല.`,
  },

  sms: {
    importTitle: 'പഴയ SMS ഇറക്കുമതി ചെയ്യുക',
    importHint:
      'എത്ര ദിവസത്തെ സന്ദേശങ്ങൾ പരിശോധിക്കണമെന്ന് തിരഞ്ഞെടുക്കൂ. നിങ്ങൾ സ്ഥിരീകരിക്കുന്ന ബാങ്ക് ഇടപാടുകൾ മാത്രം അവലോകനത്തിന് ചേർക്കും.',
    historyDays: (n: number) => n + ' ദിവസം',
    scanMessages: 'SMS പരിശോധിക്കുക',
    scanAgain: 'വീണ്ടും പരിശോധിക്കുക',
    scanningHistory: 'ഈ ഫോണിലെ സന്ദേശങ്ങൾ പരിശോധിക്കുന്നു…',
    importingHistory: 'ആവർത്തനങ്ങൾ പരിശോധിച്ച് അവലോകനത്തിന് ചേർക്കുന്നു…',
    scanSummary: (scanned: number, found: number) =>
      'പരിശോധിച്ചത് ' + scanned + ' · പുതിയ ഇടപാടുകൾ ' + found,
    scanSkipped: (duplicates: number, ignored: number, other: number) =>
      'ആവർത്തിച്ചവ ' +
      duplicates +
      ' · ഒഴിവാക്കിയവ ' +
      ignored +
      ' · മറ്റ് SMS ' +
      other,
    historySkippedHint:
      'വായിക്കാനാകാത്ത ബാങ്ക് അറിയിപ്പുകൾ, ഒഴിവാക്കിയ അക്കൗണ്ടുകൾ, തിരിച്ചടവുകൾ എന്നിവ ഒഴിവാക്കും. നേരത്തേ ചേർത്തവ ആവർത്തനങ്ങളാണ്.',
    historyConfirmHint:
      'അവലോകനത്തിനുള്ള ഇടപാടുകൾ തിരഞ്ഞെടുക്കൂ. തരംതിരിച്ച ശേഷം മാത്രം ചെലവിൽ ചേർക്കും. പഴയ തീയതികൾ മാറില്ല.',
    historyAtm: (amount: string) => 'ATM ൽ നിന്ന് എടുത്തത് ' + amount,
    chooseHistory: (n: number) => 'ആദ്യത്തെ ' + n + ' എണ്ണം തിരഞ്ഞെടുക്കുക',
    clearHistorySelection: 'തിരഞ്ഞെടുപ്പ് നീക്കുക',
    historyLimit:
      'ഒരേസമയം 200 എണ്ണം വരെ ചേർക്കാം. ബാക്കിയുള്ളവയ്ക്ക് വീണ്ടും പരിശോധിക്കുക.',
    historyMore: 'കൂടുതൽ ഇടപാടുകൾ കാണുക',
    confirmHistory: (n: number) => 'സ്ഥിരീകരിക്കുക (' + n + ')',
    importedHistory: (n: number) =>
      n === 0
        ? 'പുതിയ ഇടപാടുകളില്ല. വീണ്ടും പരിശോധിക്കൂ.'
        : 'അവലോകനത്തിന് ചേർത്തത് · ' + n,
    reviewHistory: 'ബാങ്ക് SMS പരിശോധിക്കുക',
    historyError:
      'സന്ദേശങ്ങൾ വായിക്കാനായില്ല. SMS അനുമതി പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
    setupTitle: 'ബാങ്ക് SMS-ൽ നിന്ന് ചെലവുകൾ ട്രാക്ക് ചെയ്യുക',
    setupBody:
      'ബാങ്ക് അയക്കുന്ന ഇടപാട് SMS ഈ ഫോണിൽ വച്ച് വായിച്ച് ഓരോ ചെലവും പ്ലാനിൽ ചേർക്കാൻ PayPlan-ന് കഴിയും.',
    points: [
      'ബാങ്കുകളുടെയും UPI ആപ്പുകളുടെയും SMS മാത്രമേ വായിക്കൂ. OTP, വ്യക്തിപരമായ സന്ദേശങ്ങൾ, പരസ്യങ്ങൾ എന്നിവ ഒഴിവാക്കും.',
      'ഓരോ ബാങ്ക് SMS-ൽ നിന്നും തുക, കട അല്ലെങ്കിൽ ആൾ, തീയതി, അക്കൗണ്ടിന്റെ അവസാന 4 അക്കങ്ങൾ എന്നിവ മാത്രം സൂക്ഷിക്കും.',
      'SMS-ന്റെ ഉള്ളടക്കം ഫോണിൽ നിന്ന് പുറത്തുപോകില്ല. അപ്‌ലോഡ് ചെയ്യുകയോ ബാക്കപ്പ് എടുക്കുകയോ പങ്കിടുകയോ ചെയ്യില്ല.',
      'നിങ്ങൾ ടാപ്പ് ചെയ്യാതെ ഒന്നും പ്ലാനിൽ ചേരില്ല. ഏത് ചെലവിനും “ട്രാക്ക് ചെയ്യേണ്ട” എന്ന് പറയാം.',
      'സെറ്റിങ്സിൽ എപ്പോൾ വേണമെങ്കിലും ഇത് ഓഫ് ചെയ്യാം.',
    ],
    allow: 'SMS ട്രാക്കിങ് അനുവദിക്കുക',
    notNow: 'ഇപ്പോൾ വേണ്ട',
    denied:
      'SMS വായിക്കാൻ Android അനുവദിച്ചില്ല. ഫോണിന്റെ സെറ്റിങ്സിൽ അനുവദിക്കാം, അല്ലെങ്കിൽ ചെലവുകൾ കൈകൊണ്ട് ചേർക്കുന്നത് തുടരാം.',
    openPhoneSettings: 'ഫോൺ സെറ്റിങ്സ് തുറക്കുക',
    homeCardBody: 'ടൈപ്പ് ചെയ്യുന്നതിന് പകരം ഒറ്റ ടാപ്പിൽ ചെലവുകൾ ചേർക്കാം.',
    setUp: 'സെറ്റ് ചെയ്യുക',
    toSort: (n: number) =>
      n === 1 ? 'തരംതിരിക്കാൻ 1 ബാങ്ക് SMS' : `തരംതിരിക്കാൻ ${n} ബാങ്ക് SMS`,
    sortNow: 'ഇപ്പോൾ തരംതിരിക്കുക',
    reviewTitle: 'ബാങ്ക് SMS',
    empty: 'തരംതിരിക്കാൻ ഒന്നുമില്ല. പുതിയ ബാങ്ക് SMS ഇവിടെ കാണാം.',
    debitAt: (amount: string, who: string) => `${who}-ൽ ${amount}`,
    debit: (amount: string) => `${amount} ചെലവായി`,
    creditFrom: (amount: string, who: string) =>
      `${who}-ൽ നിന്ന് ${amount} ലഭിച്ചു`,
    credit: (amount: string) => `${amount} ലഭിച്ചു`,
    refund: (amount: string) => `${amount} റീഫണ്ട്`,
    reversal: (amount: string) => `${amount} പേയ്മെന്റ് തിരികെ വന്നു`,
    failed: (amount: string) => `${amount} പേയ്മെന്റ് പരാജയപ്പെട്ടു`,
    account: (last4: string) => `അക്കൗണ്ട് ··${last4}`,
    creditCardTag: 'ക്രെഡിറ്റ് കാർഡ് · സ്വൈപ്പ് ചെയ്ത ദിവസം എണ്ണും',
    atmTag: 'ATM പിൻവലിക്കൽ · ക്യാഷ് വാലറ്റിലേക്ക് മാറും',
    moveToWallet: 'ക്യാഷ് വാലറ്റിലേക്ക് മാറ്റുക',
    whichBucket: 'ഇത് ഏത് ബക്കറ്റിൽ നിന്നാണ്?',
    dontTrack: 'ട്രാക്ക് ചെയ്യേണ്ട',
    neverTrack: (who: string) => `${who} ഇനി ട്രാക്ക് ചെയ്യേണ്ട`,
    neverCount: (who: string) => `${who}-ൽ നിന്നുള്ള പണം ഇനി കണക്കാക്കേണ്ട`,
    addedTo: (bucket: string, day: string) => `${bucket}-ൽ ചേർത്തു · ${day}`,
    countsIn: (month: string) =>
      `ഇത് ${month}-ലാണ് കണക്കാക്കുന്നത്, അതിനാൽ ഈ മാസത്തെ തുകകൾ മാറില്ല.`,
    olderTitle: (n: number, month: string) =>
      `${n} SMS നിങ്ങളുടെ പ്ലാൻ ${month}-ന് തുടങ്ങുന്നതിന് മുമ്പുള്ളതാണ്.`,
    olderBody: 'അവ ഈ മാസത്തെ പ്ലാനിനെ മാറ്റില്ല.',
    skipOlder: 'അവ ട്രാക്ക് ചെയ്യേണ്ട',
    whatIsIt: 'ഇത് എന്താണ്? നിങ്ങൾ തിരഞ്ഞെടുക്കുന്നതുവരെ ഒന്നും മാറില്ല.',
    incomeFrom: (name: string) => `വരുമാനം: ${name}`,
    notInPlan: 'എന്റെ പ്ലാനിന്റെ ഭാഗമല്ല',
    later: 'പിന്നീട് ചോദിക്കുക',
    waitingTag: 'കാത്തിരിക്കുന്നു',
    putBack: (bucket: string) => `${bucket}-ലേക്ക് തിരികെ ചേർക്കുക`,
    removeSpend: (bucket: string) => `${bucket}-ൽ നിന്ന് ചെലവ് നീക്കുക`,
    keepSpend: 'ചെലവ് നിലനിർത്തുക',
    salaryIn: 'ശമ്പളം വന്നു. പുതിയ മാസം തുടങ്ങണോ?',
    answeredTitle: 'അടുത്തിടെ തരംതിരിച്ചവ',
    answers: {
      tracked: (bucket: string) => `${bucket}-ൽ ചേർത്തു`,
      wallet: 'ക്യാഷ് വാലറ്റിലേക്ക് മാറ്റി',
      ignored: 'ട്രാക്ക് ചെയ്തില്ല',
      income: 'വരുമാനം',
      not_in_plan: 'എന്റെ പ്ലാനിന്റെ ഭാഗമല്ല',
      done: 'പ്രയോഗിച്ചു',
    },
    undo: 'പഴയപടിയാക്കുക',
    notSaved: 'അത് സേവ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക.',
    unsortedTitle: 'തരംതിരിക്കാത്തവ',
    unsortedItemTitle: 'ബാങ്ക് SMS വായിക്കാനായില്ല',
    unsortedDismiss: 'കഴിഞ്ഞു',
    unsorted: (n: number) =>
      n === 1
        ? '1 ബാങ്ക് SMS വായിക്കാനായില്ല. ആ ചെലവ് കൈകൊണ്ട് ചേർക്കുക.'
        : `${n} ബാങ്ക് SMS വായിക്കാനായില്ല. ആ ചെലവുകൾ കൈകൊണ്ട് ചേർക്കുക.`,
    settingsRow: 'ബാങ്ക് SMS ട്രാക്കിങ്',
    on: 'ഓൺ',
    off: 'ഓഫ്',
    onBody: 'പുതിയ ബാങ്ക് SMS ഏത് ബക്കറ്റിലാണെന്ന് ചോദിക്കും.',
    offBody: 'ബാങ്ക് SMS വായിക്കുന്നില്ല. ഹോമിൽ ചെലവുകൾ കൈകൊണ്ട് ചേർക്കുക.',
    noPermission:
      'PayPlan-ൽ ട്രാക്കിങ് ഓൺ ആണ്, പക്ഷേ SMS വായിക്കാൻ Android അനുവദിക്കുന്നില്ല.',
    turnOn: 'ഓൺ ചെയ്യുക',
    turnOff: 'ഓഫ് ചെയ്യുക',
    accountsTitle: 'അക്കൗണ്ടുകൾ',
    accountsHint: 'ടിക്ക് ചെയ്ത അക്കൗണ്ടുകളുടെ SMS മാത്രം വായിക്കും.',
    noAccounts: 'ആദ്യ ബാങ്ക് SMS-ന് ശേഷം നിങ്ങളുടെ അക്കൗണ്ടുകൾ ഇവിടെ കാണാം.',
    rulesTitle: 'എപ്പോഴും ഒഴിവാക്കുന്നവ',
    noRules:
      'ആരുമില്ല. ട്രാക്ക് ചെയ്യേണ്ട എന്ന് പറയുമ്പോൾ “എപ്പോഴും” ടിക്ക് ചെയ്യുക.',
    removeRule: (who: string) => `${who}-നെ ഒഴിവാക്കുന്നത് നിർത്തുക`,
    privacy: 'SMS-ന്റെ ഉള്ളടക്കം ഫോണിൽ നിന്ന് പുറത്തുപോകില്ല.',
  },
  scanPay: {
    open: 'സ്കാൻ ചെയ്ത് പേ ചെയ്യൂ',
    title: 'സ്കാൻ & പേ',
    intro:
      'കടയുടെ UPI QR സ്കാൻ ചെയ്യൂ, അത് നിങ്ങളുടെ പ്ലാനിനെ എങ്ങനെ ബാധിക്കുമെന്ന് കാണൂ, എന്നിട്ട് നിങ്ങളുടെ സ്വന്തം UPI ആപ്പിൽ പണമടയ്ക്കൂ.',
    safety:
      'PayPlan നിങ്ങളുടെ UPI PIN കാണുന്നില്ല, പണം നീക്കുന്നുമില്ല. പണമടയ്ക്കുന്നത് നിങ്ങളുടെ UPI ആപ്പിലാണ്.',
    scan: 'UPI QR സ്കാൻ ചെയ്യൂ',
    fromGallery: 'ഗാലറിയിൽ നിന്ന് QR എടുക്കൂ',
    upiId: (id: string) => `UPI ഐഡി: ${id}`,
    copyUpiId: 'UPI ഐഡി കോപ്പി ചെയ്യൂ',
    copiedUpiId: 'UPI ഐഡി കോപ്പി ചെയ്തു',
    directFallback:
      'സുരക്ഷാ കാരണങ്ങളാൽ UPI ആപ്പ് ഈ ലിങ്ക് നിരസിച്ചാൽ, മുകളിലെ UPI ഐഡി കോപ്പി ചെയ്ത് GPay, PhonePe, അല്ലെങ്കിൽ Paytm വഴി നേരിട്ട് അടച്ച ശേഷം ഇവിടെ വന്ന് സ്ഥിരീകരിക്കൂ.',
    openSettings: 'ഫോൺ സെറ്റിങ്സ് തുറക്കുക',
    problems: {
      not_upi: 'ഈ QR ഒരു UPI പേയ്‌മെന്റ് കോഡ് അല്ല. കടയുടെ UPI QR നോക്കൂ.',
      no_qr:
        'ആ ചിത്രത്തിൽ QR കോഡ് കണ്ടില്ല. UPI QR ഉള്ള ഒരു ചിത്രം തിരഞ്ഞെടുക്കൂ.',
      camera_denied:
        'PayPlan-ന് ക്യാമറ അനുമതി നൽകിയിട്ടില്ല. UPI QR സ്കാൻ ചെയ്യാൻ ക്യാമറ അനുമതി നൽകൂ.',
      no_scanner:
        'ഈ ഫോണിൽ ക്യാമറ സ്കാനർ തുറക്കാനായില്ല. മറ്റ് ക്യാമറ ആപ്പുകൾ അടച്ച് വീണ്ടും ശ്രമിക്കൂ.',
      no_upi_app:
        'ഈ ഫോണിൽ UPI ആപ്പ് ഒന്നും കണ്ടില്ല. പണമടയ്ക്കാൻ GPay, PhonePe, Paytm അല്ലെങ്കിൽ നിങ്ങളുടെ ബാങ്ക് ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യൂ.',
      amount: 'രൂപയിൽ ഒരു തുക നൽകൂ, ഉദാ. 540.',
      not_saved: 'ഈ പേയ്‌മെന്റ് സേവ് ചെയ്യാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കൂ.',
    },
    payTo: (name: string) => `${name}-ന് പണമടയ്ക്കൂ`,
    unnamed: 'UPI പേയ്‌മെന്റ്',
    amount: 'തുക',
    amountFixed: 'ഈ തുക QR-ൽ തന്നെ ഉള്ളതാണ്.',
    fromBucket: 'ഏത് ബക്കറ്റിൽ നിന്ന്?',
    spendChange: (before: string, after: string) =>
      `ചെലവിന് ബാക്കി: ${before} → ${after}`,
    notFromSpend: (bucket: string) =>
      `${bucket}-ൽ നിന്നാണ്: ഇന്ന് ചെലവാക്കാവുന്ന തുക മാറില്ല.`,
    pay: (amount: string) => `${amount} UPI ആപ്പിൽ അടയ്ക്കൂ`,
    payNoAmount: 'UPI ആപ്പിൽ അടയ്ക്കൂ',
    chooser: 'ഇതിൽ അടയ്ക്കൂ',
    opening: 'UPI ആപ്പിൽ പേയ്‌മെന്റ് പൂർത്തിയാക്കി ഇവിടേക്ക് തിരിച്ചുവരൂ.',
    didYouPay: (amount: string, name: string) =>
      `${name}-ന് ${amount} അടച്ചത് വിജയിച്ചോ?`,
    appSaid: {
      success: 'പേയ്‌മെന്റ് വിജയിച്ചു എന്ന് UPI ആപ്പ് പറയുന്നു.',
      failure: 'പേയ്‌മെന്റ് പരാജയപ്പെട്ടു എന്ന് UPI ആപ്പ് പറയുന്നു.',
      submitted:
        'പേയ്‌മെന്റ് ഇപ്പോഴും പ്രോസസ്സ് ചെയ്യുന്നു എന്ന് UPI ആപ്പ് പറയുന്നു.',
      unknown: 'UPI ആപ്പ് ഒന്നും പറഞ്ഞില്ല.',
      no_app: 'UPI ആപ്പ് തുറന്നില്ല.',
    },
    yesPaid: 'അതെ, ഞാൻ അടച്ചു',
    notPaid: 'ഇല്ല, നടന്നില്ല',
    added: (amount: string, bucket: string) => `${amount} ${bucket}-ൽ ചേർത്തു.`,
    waitingSms: 'ബാങ്ക് SMS വരുമ്പോൾ ഇത് ഉറപ്പാക്കും.',
    smsOff:
      'പേയ്‌മെന്റുകൾ തനിയെ ഉറപ്പാക്കാൻ Settings-ൽ ബാങ്ക് SMS ട്രാക്കിംഗ് ഓണാക്കൂ.',
    matched: 'നിങ്ങളുടെ ബാങ്ക് SMS ഉറപ്പാക്കി.',
    done: 'കഴിഞ്ഞു',
    scanAnother: 'മറ്റൊന്ന് സ്കാൻ ചെയ്യൂ',
    recent: 'അടുത്തിടെയുള്ള പേയ്‌മെന്റുകൾ',
    noRecent: 'സ്കാൻ & പേ വഴി അടയ്ക്കുന്നവ ഇവിടെ കാണാം.',
    status: {
      opened: 'അടച്ചോ?',
      pending: 'ബാങ്ക് SMS-നായി കാത്തിരിക്കുന്നു',
      matched: 'SMS ഉറപ്പാക്കി',
      cancelled: 'അടച്ചില്ല',
    },
    upgradeTitle: 'സ്കാൻ & പേ PayPlan Plus-ന്റെ ഭാഗമാണ്',
    upgradeBody:
      'QR സ്കാൻ ചെയ്ത്, പ്ലാനുമായി ഒത്തുനോക്കി, നിങ്ങളുടെ സ്വന്തം UPI ആപ്പിൽ അടയ്ക്കൂ. ബാക്കിയെല്ലാം സൗജന്യ പ്ലാനിൽ തുടരും.',
  },
  receipts: {
    scan: 'ബിൽ സ്കാൻ ചെയ്യുക',
    recognition: {
      partial: 'ചില വിവരങ്ങൾ ലഭിച്ചു. പരിശോധിച്ച് വിട്ടുപോയവ ചേർക്കുക.',
      ocrUnavailable:
        'അക്ഷരങ്ങൾ വായിക്കാൻ ഇപ്പോൾ കഴിയുന്നില്ല. മോഡൽ ഡൗൺലോഡ് ചെയ്യാൻ ഇന്റർനെറ്റുമായി ബന്ധിപ്പിച്ച് വീണ്ടും ശ്രമിക്കുക.',
      labelUnavailable:
        'ഉൽപ്പന്നം തിരിച്ചറിയാനുള്ള മോഡൽ ലഭ്യമല്ല. ഡൗൺലോഡ് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.',
      noText:
        'വിവരങ്ങൾ തിരിച്ചറിയാനായില്ല. കൂടുതൽ വെളിച്ചത്തിൽ അടുത്തുനിന്ന് ഫോട്ടോ എടുക്കുക.',
      unstructured:
        'അക്ഷരങ്ങൾ കണ്ടെത്തിയെങ്കിലും വിവരങ്ങൾ വ്യക്തമല്ല. ബിൽ ക്രോപ്പ് ചെയ്യുക അല്ലെങ്കിൽ നേരിട്ട് ചേർക്കുക.',
      product: 'ഉൽപ്പന്നവും വിഭാഗവും പരിശോധിക്കുക. വില നേരിട്ട് ചേർക്കുക.',
      receipt:
        'സേവ് ചെയ്യുന്നതിന് മുമ്പ് ബില്ലിലെ വിവരങ്ങൾ ചിത്രവുമായി ഒത്തുനോക്കുക.',
    },
    scanInfo:
      'ബിൽ ക്രോപ്പ് ചെയ്യാൻ സ്കാനർ ഉപയോഗിക്കുക. ഉൽപ്പന്നത്തിന് താഴെയുള്ള ക്യാമറ ഉപയോഗിക്കാം. ആദ്യ തവണ മോഡൽ ഡൗൺലോഡ് വേണ്ടിവരാം.',
    billDate: 'ബിൽ തീയതി (YYYY-MM-DD)',
    barcode: 'ഉൽപ്പന്ന ബാർകോഡ്',
    tax: 'നികുതി അല്ലെങ്കിൽ ചാർജ്',
    quantity: 'എണ്ണം',
    unit: 'യൂണിറ്റ് വില (₹)',
    lineTotal: 'ആകെ വില (₹)',
    removeLine: 'വരി നീക്കുക',
    addItem: 'ഇനം ചേർക്കുക',
    addTax: 'നികുതി ചേർക്കുക',
    manual: 'വിവരങ്ങൾ നേരിട്ട് നൽകുക. സ്കാൻ ലഭ്യമാകണമെന്നില്ല.',
    review: 'സേവ് ചെയ്യുന്നതിന് മുമ്പ് ചിത്രവുമായി ഒത്തുനോക്കുക.',
    mismatch: 'തുകകൾ പൊരുത്തപ്പെടുന്നില്ല. ബിൽ പരിശോധിക്കുക.',
    upiFound: 'UPI കോഡ് കണ്ടെത്തി. പണം അയയ്ക്കില്ല.',
    open: 'ബില്ലുകളും രസീതുകളും',
    title: 'ബില്ലുകളും രസീതുകളും',
    intro:
      'വാറന്റി ബില്ലുകളും രസീതുകളും ചെറിയ സൈസിൽ ഈ ഫോണിൽ സുരക്ഷിതമായി സൂക്ഷിച്ച് ആവശ്യമുള്ളപ്പോൾ തിരഞ്ഞു കണ്ടെത്താം.',
    searchPlaceholder: 'സാധനം, കട, വിഭാഗം അല്ലെങ്കിൽ കുറിപ്പ് തിരയൂ',
    captureCamera: 'ബിൽ ഫോട്ടോ എടുക്കൂ',
    pickGallery: 'ഗാലറിയിൽ നിന്ന് എടുക്കൂ',
    empty:
      'ഇതുവരെ രസീതുകൾ ഒന്നും സൂക്ഷിച്ചിട്ടില്ല. ക്യാമറയോ ഗാലറിയോ ഉപയോഗിച്ച് ചേർക്കൂ.',
    noMatches: 'തിരച്ചിലുമായി ചേരുന്ന രസീതുകൾ ഇല്ല.',
    attachHint: 'ബിൽ ചേർക്കൂ',
    linkedToSpend: 'ചെലവുമായി ബന്ധിപ്പിച്ചത്',
    warrantyLabel: (date: string) => `വാറന്റി ${date} വരെ`,
    sizeKb: (kb: number) => `${kb} KB`,
    formTitle: 'ബിൽ വിവരങ്ങൾ സൂക്ഷിക്കൂ',
    itemTitle: 'ബില്ലിന്റെ പേര് (ഉദാ. മിക്സി വാറന്റി)',
    merchant: 'കടയുടെ പേര് (നിർബന്ധമില്ല)',
    amount: 'തുക ₹-യിൽ (നിർബന്ധമില്ല)',
    warranty: 'വാറന്റി അവസാന തീയതി (YYYY-MM-DD, നിർബന്ധമില്ല)',
    note: 'കുറിപ്പ് (നിർബന്ധമില്ല)',
    save: 'രസീത് സൂക്ഷിക്കൂ',
    share: 'ഫോട്ടോ ഷെയർ ചെയ്യൂ',
    deleteReceipt: 'രസീത് നീക്കം ചെയ്യൂ',
    deleteConfirm: 'ഈ ബിൽ ഫോട്ടോ ഫോണിൽ നിന്ന് നീക്കം ചെയ്യണോ?',
    deleteYes: 'നീക്കം ചെയ്യൂ',
    deleteCancel: 'വേണ്ട',
    problems: {
      cameraDenied:
        'ക്യാമറ അനുമതി നിഷേധിച്ചു. ഗാലറിയിൽ നിന്ന് ഫോട്ടോ തിരഞ്ഞെടുക്കുകയോ Settings-ൽ അനുമതി നൽകുകയോ ചെയ്യൂ.',
      unavailable: 'ക്യാമറ തുറക്കാനോ ഫോട്ടോ വായിക്കാനോ കഴിഞ്ഞില്ല.',
      titleRequired: 'ഈ ബില്ലിന് ഒരു ചെറിയ പേര് നൽകൂ.',
      invalidDetails: 'തീയതി, ബാർകോഡ്, ഇനം, എണ്ണം, വില എന്നിവ പരിശോധിക്കുക.',
      scanUnavailable: 'സ്കാനർ ലഭ്യമല്ല. ക്യാമറയോ ഗാലറിയോ ഉപയോഗിക്കുക.',
      invalidWarranty: 'വാറന്റി തീയതി YYYY-MM-DD രൂപത്തിൽ നൽകൂ.',
      invalidAmount: 'ശരിയായ തുക രൂപയിൽ നൽകൂ.',
      deleteFailed: 'രസീതും ചിത്രവും മായ്ച്ചതായി ഉറപ്പാക്കാനായില്ല.',
      shareFailed: 'ചിത്രം പങ്കിടാനായില്ല.',
      saveFailed: 'ഇപ്പോൾ ഈ രസീത് സൂക്ഷിക്കാൻ കഴിഞ്ഞില്ല.',
    },
    upgradeTitle: 'ബിൽ & രസീത് സ്റ്റോറേജ് PayPlan Plus-ന്റെ ഭാഗമാണ്',
    upgradeBody:
      'വാറന്റി ബില്ലുകളും രസീതുകളും ചെറിയ സൈസിൽ ഫോണിൽ സൂക്ഷിക്കാനും തിരയാനും Plus ഉപയോഗിക്കൂ. ബാക്കിയെല്ലാം സൗജന്യ പ്ലാനിൽ തുടരും.',
  },
  insights: {
    open: 'ഇൻസൈറ്റുകളും പ്രവചനവും',
    title: 'ഇൻസൈറ്റുകളും പ്രവചനവും',
    intro:
      'കഴിഞ്ഞ മാസവുമായി ഈ മാസത്തെ ചെലവുകൾ താരതമ്യം ചെയ്യാനും ആവർത്തിക്കുന്ന ബില്ലുകളും 6 മാസത്തെ സേവിംഗ്സ് പ്രവചനവും കാണാനും.',
    loading: 'കണക്കുകൾ തയ്യാറാക്കുന്നു…',
    loadError: 'ഇപ്പോൾ ഇൻസൈറ്റുകൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല.',
    retry: 'വീണ്ടും ശ്രമിക്കൂ',
    summaryTitle: 'ഈ മാസം ചെലവാക്കിയത്',
    previousSpent: (amount: string) => `കഴിഞ്ഞ മാസം: ${amount}`,
    deltaSame: 'കഴിഞ്ഞ മാസത്തെപ്പോലെ തന്നെ ചെലവ്',
    deltaUp: (diff: string, pct: number) =>
      `കഴിഞ്ഞ മാസത്തേക്കാൾ ${diff} കൂടുതൽ (+${pct}%)`,
    deltaDown: (diff: string, pct: number) =>
      `കഴിഞ്ഞ മാസത്തേക്കാൾ ${diff} കുറവ് (−${pct}%)`,
    savingsRate: (pct: number) =>
      `വരുമാനത്തിന്റെ ${pct}% ലക്ഷ്യങ്ങൾക്കായി മാറ്റിവയ്ക്കുന്നു`,
    currentPartialNote: (start: string, end: string) => `${start} – ${end}`,
    noPrevCycleNote: 'ആദ്യ സൈക്കിൾ',
    forecastRange: (from: string, to: string) => `${from} – ${to}`,
    categoriesTitle: 'വിഭാഗം അനുസരിച്ച്',
    noCategories: 'ചെലവുകൾ ചേർത്താൽ വിഭാഗങ്ങളുടെ കണക്ക് കാണാം.',
    recurringTitle: 'ആവർത്തിക്കുന്ന ബില്ലുകളും സബ്സ്ക്രിപ്ഷനുകളും',
    noRecurring: 'അടുത്ത ചെലവുകളിൽ ആവർത്തിക്കുന്ന ബില്ലുകളൊന്നും കണ്ടില്ല.',
    recurringDetail: (count: number, lastOn: string) =>
      `${count} തവണ · അവസാന തീയതി ${lastOn}`,
    planned:
      'പ്ലാൻ പ്രകാരം ഓരോ മാസവും മാറ്റിവെച്ചാൽ ആകെ ലഭിക്കുന്ന തുകയാണ് ഗ്രാഫിൽ.',
    scenario:
      'കഴിഞ്ഞ മാസത്തെ ചെലവ് തുടർന്നാൽ ബാക്കിത്തുക സമ്പാദ്യത്തിലേക്ക് ചേർക്കും. അധികച്ചെലവ് സമ്പാദ്യം കുറയ്ക്കും. കുറഞ്ഞ തുക പൂജ്യം.',
    pace: (amount: string) => 'മുൻ മാസത്തെ ചെലവ് തുടർന്നാൽ · ' + amount,
    previous: (amount: string) => 'മുൻ മാസം · ' + amount,
    forecastTitle: '6 മാസത്തെ സേവിംഗ്സ് പ്രവചനം',
    projectedGoals: 'ലക്ഷ്യങ്ങൾ എത്താവുന്ന സമയം',
    goalReached: (name: string) => `${name}: ലക്ഷ്യം നേടിക്കഴിഞ്ഞു`,
    goalReady: (name: string, date: string) => `${name}: ${date}-ന് തയ്യാറാകും`,
    goalUnreachable: (name: string) =>
      `${name}: ഇപ്പോഴത്തെ നിരക്കിൽ എത്താൻ കഴിയില്ല`,
    upgradeTitle: 'ഇൻസൈറ്റുകളും പ്രവചനവും PayPlan Plus-ന്റെ ഭാഗമാണ്',
    upgradeBody:
      'ചെലവിലെ മാറ്റങ്ങളും ആവർത്തിക്കുന്ന ബില്ലുകളും 6 മാസത്തെ സേവിംഗ്സ് പ്രവചനവും കാണാൻ Plus ഉപയോഗിക്കൂ. ബാക്കിയെല്ലാം സൗജന്യ പ്ലാനിൽ തുടരും.',
  },
  lock: {
    title: 'PayPlan ലോക്ക് ചെയ്തിരിക്കുന്നു',
    unlock: 'അൺലോക്ക് ചെയ്യുക',
    promptTitle: 'PayPlan അൺലോക്ക് ചെയ്യുക',
  },

  emergency: {
    name: 'അടിയന്തര ഫണ്ട്',
    title: 'അടിയന്തര ഫണ്ടിൽ തുടങ്ങണോ?',
    body: (amount: string) =>
      `നിങ്ങളുടെ മൂന്ന് മാസത്തെ സ്ഥിര ചെലവുകൾ ${amount} ആണ്. ജോലി നഷ്ടപ്പെടുകയോ ആശുപത്രി ബിൽ വരികയോ ചെയ്താൽ കടം വാങ്ങേണ്ടി വരാതിരിക്കാൻ ഇത് സഹായിക്കും.`,
    add: 'അടിയന്തര ഫണ്ട് ചേർക്കുക',
    notNow: 'ഇപ്പോൾ വേണ്ട',
  },

  problems: {
    NameMissing: 'ഒരു പേര് ചേർക്കൂ.',
    AmountNotPositive: '₹0-ൽ കൂടുതൽ തുക നൽകൂ.',
    AmountTooLarge: 'ആ തുക വളരെ കൂടുതലാണ്.',
    PayDayOutOfRange: '1 മുതൽ 31 വരെയുള്ള ദിവസം തിരഞ്ഞെടുക്കൂ.',
    PayDayMissing: 'സാധാരണ വരുന്ന ദിവസം ചേർക്കൂ.',
    MinimumNegative: 'കുറഞ്ഞ മാസം ₹0-ൽ താഴെയാകരുത്.',
    MinimumAboveEstimate: 'കുറഞ്ഞ മാസം സാധാരണ തുകയേക്കാൾ കൂടരുത്.',
    MinimumOnMonthlyIncome:
      'ക്രമമില്ലാത്ത വരുമാനത്തിന് മാത്രമേ കുറഞ്ഞ മാസം ഉള്ളൂ.',
    DueDayOutOfRange: '1 മുതൽ 31 വരെയുള്ള ദിവസം തിരഞ്ഞെടുക്കൂ.',
    RepeatNotSupported: 'എത്ര ഇടവിട്ട് ആവർത്തിക്കുന്നു എന്ന് തിരഞ്ഞെടുക്കൂ.',
    SavedNegative: 'ഇതുവരെ സേവ് ചെയ്തത് ₹0-ൽ താഴെയാകരുത്.',
    SavedAboveTarget: 'ഇതുവരെ സേവ് ചെയ്തത് ലക്ഷ്യത്തേക്കാൾ കൂടുതലാണ്.',
    GoalArchived: 'ഈ ലക്ഷ്യം ആർക്കൈവ് ചെയ്തതിനാൽ മാറ്റാനാകില്ല.',
    TargetMonthInvalid: 'അടുത്ത മാസം മുതലുള്ള ഒരു മാസം തിരഞ്ഞെടുക്കൂ.',
    AmountInvalid: 'രൂപയിൽ തുക നൽകൂ, ഉദാ. 12000.',
  },

  goalLedger: {
    openButton: 'സമ്പാദ്യം രേഖപ്പെടുത്തലും ചരിത്രവും',
    title: 'രേഖപ്പെടുത്തിയ ലക്ഷ്യ സമ്പാദ്യം',
    instruction:
      'PayPlan ഒരിക്കലും പണം മാറ്റുകയോ സൂക്ഷിക്കുകയോ ഇല്ല. നിങ്ങളുടെ ബാങ്ക്/UPI ആപ്പിൽ പണം മാറ്റിവെച്ച ശേഷം മാത്രം ഇവിടെ രേഖപ്പെടുത്തുക.',
    cycleRecorded: (net: string, inAmt: string, outAmt: string) =>
      `ഈ മാസം രേഖപ്പെടുത്തിയത്: ${net} (+${inAmt} ചേർത്തു / -${outAmt} പിൻവലിച്ചു)`,
    noCycleActivity:
      'ഈ മാസത്തിൽ ഇതുവരെ സമ്പാദ്യമോ പിൻവലിക്കലോ രേഖപ്പെടുത്തിയിട്ടില്ല.',
    recordTab: 'സമ്പാദ്യം ചേർക്കൂ',
    withdrawTab: 'പിൻവലിക്കൂ',
    amountLabel: 'തുക',
    noteLabel: 'കുറിപ്പ് (ഐച്ഛികം)',
    recordButton: 'സമ്പാദ്യം രേഖപ്പെടുത്തൂ',
    withdrawButton: 'പിൻവലിക്കൽ രേഖപ്പെടുത്തൂ',
    historyTitle: 'ലഡ്ജർ ചരിത്രം',
    noHistory: 'ഇതുവരെ രേഖപ്പെടുത്തിയ ചരിത്രമൊന്നുമില്ല.',
    duplicateIgnored:
      'ഈ എൻട്രി ഇതിനകം രേഖപ്പെടുത്തിയിട്ടുണ്ട് — ബാലൻസ് വീണ്ടും മാറ്റിയില്ല.',
    migratedDateUnknown: 'അപ്‌ഗ്രേഡ് സമയത്തെ ആരംഭ ബാലൻസ് (പഴയ തീയതി ലഭ്യമല്ല)',
    undo: 'തിരുത്തൂ',
    reversed: 'തിരുത്തി',
    entryLine: (typeLabel: string, amount: string, balanceAfter: string) =>
      `${typeLabel}: ${amount} → ബാലൻസ് ${balanceAfter}`,
    types: {
      opening: 'ആരംഭ ബാലൻസ്',
      contribution: 'സേവ് ചെയ്തു',
      withdrawal: 'പിൻവലിച്ചു',
      correction: 'തിരുത്തൽ',
      rollover: 'മാസാവസാന റോൾഓവർ',
    },
    problems: {
      AmountNotPositive: '₹0-ൽ കൂടുതൽ തുക നൽകൂ.',
      AmountTooLarge: 'ഈ തുക PayPlan അനുവദിക്കുന്നതിനേക്കാൾ വലുതാണ്.',
      NoteTooLong: 'കുറിപ്പ് 160 അക്ഷരത്തിൽ കുറവായിരിക്കണം.',
      GoalNotFound: 'ആ ലക്ഷ്യം കണ്ടെത്താനായില്ല.',
      GoalArchived: 'ആർക്കൈവ് ചെയ്ത ലക്ഷ്യത്തിൽ മാറ്റം വരുത്താനാകില്ല.',
      SavedAboveTarget:
        'ഈ തുക ലക്ഷ്യത്തേക്കാൾ കൂടുതലാകും. ലക്ഷ്യ തുക കൂട്ടുകയോ കുറഞ്ഞ തുക നൽകുകയോ ചെയ്യൂ.',
      InsufficientSaved:
        'പിൻവലിക്കാൻ ആവശ്യമായ രേഖപ്പെടുത്തിയ സമ്പാദ്യം ഇല്ല. ബാലൻസ് ₹0-ൽ താഴെയാകില്ല.',
      EntryNotFound: 'ആ ചരിത്ര എൻട്രി കണ്ടെത്താനായില്ല.',
      AlreadyReversed: 'ഈ എൻട്രി ഇതിനകം തിരുത്തിക്കഴിഞ്ഞു.',
      IdempotencyConflict: 'ഈ അഭ്യർത്ഥന പഴയ എൻട്രിയുമായി പൊരുത്തപ്പെടുന്നില്ല.',
      AmountInvalid: 'ശരിയായ തുക നൽകൂ, ഉദാ. 1000.',
    },
  },

  mint: {
    welcome: {
      badge: 'ബുദ്ധിയോടെ പ്ലാൻ ചെയ്യൂ. നന്നായി ചെലവഴിക്കൂ.',
      headline: 'ഓരോ രൂപയ്ക്കും ഒരു പ്ലാൻ നൽകൂ.',
      subhead:
        'ഇന്ന് എത്ര ചെലവഴിക്കാം എന്നറിയൂ, ബില്ലുകൾ കൃത്യമായി അടയ്ക്കൂ, ലക്ഷ്യങ്ങൾ നേടൂ.',
      point1Title: 'ചെലവഴിക്കും മുമ്പ് പ്ലാൻ ചെയ്യൂ',
      point1Sub: 'ആദ്യം സ്ഥിര ചെലവുകൾ, പിന്നെ നിയമം',
      point2Title: 'വിശ്വാസത്തോടെ ട്രാക്ക് ചെയ്യൂ',
      point2Sub: 'നിങ്ങളുടെ SMS ഫോണിന് പുറത്തുപോകില്ല',
      point3Title: 'ലക്ഷ്യങ്ങളിൽ എത്തൂ',
      point3Sub: 'യഥാർത്ഥ തയ്യാറാകൽ തീയതി കാണൂ',
      getStarted: 'തുടങ്ങാം',
      haveAccount: 'എനിക്ക് ഇതിനകം അക്കൗണ്ട് ഉണ്ട്',
    },
    permissions: {
      title: 'ആപ്പ് നിങ്ങൾക്കായി സജ്ജമാക്കൂ',
      subtitle: 'ഈ അനുമതികൾ പിന്നീട് എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.',
      smsTitle: 'ബാങ്ക് SMS ട്രാക്കിംഗ്',
      smsDetail: 'നിർബന്ധമില്ല · ഫോണിനുള്ളിൽ മാത്രം പ്രോസസ്സ് ചെയ്യുന്നു',
      billsTitle: 'ബിൽ ഓർമ്മപ്പെടുത്തലുകൾ',
      billsDetail: 'ബിൽ തീയതിക്ക് മുമ്പ് അറിയിപ്പ് ലഭിക്കൂ',
      lockTitle: 'ആപ്പ് ലോക്ക്',
      lockDetail: 'ഫോണിന്റെ വിരലടയാളം, ഫേസ് അല്ലെങ്കിൽ PIN ഉപയോഗിക്കൂ',
      callout: 'SMS അനുമതി ഇല്ലാതെയും വോയിസും മാനുവൽ എൻട്രിയും പ്രവർത്തിക്കും.',
      next: 'തുടരുക',
    },
    ruleSetup: {
      title: 'നിങ്ങളുടെ പണത്തിന് ഒരു ജോലി നൽകൂ',
      subtitle: 'നിങ്ങളുടെ പ്രൊഫൈലിന് അനുയോജ്യം.',
      recommended: 'നിർദ്ദേശിച്ചത്',
      perDaySafe: (daily: string) => `ദിവസം ${daily} ചെലവഴിക്കാം`,
      useRule: 'ഈ നിയമം ഉപയോഗിക്കൂ',
      compareAll: 'എല്ലാ നിയമങ്ങളും താരതമ്യം ചെയ്യൂ',
    },
    activity: {
      title: 'ഇടപാടുകൾ',
      filters: {
        all: 'എല്ലാം',
        spend: 'ചെലവ്',
        income: 'വരുമാനം',
        unsorted: 'തരംതിരിക്കാത്തവ',
        ignored: 'ഒഴിവാക്കിയവ',
      },
      noneCycle: 'ഈ മാസത്തെ ചെലവുകളൊന്നുമില്ല',
      noneDetail: 'ഒരു ചെലവ് ചേർത്ത് തുടങ്ങൂ.',
      unsortedTitle: 'തരംതിരിക്കാനുള്ള SMS',
      unsortedDetail: (n: number) => `${n} ഇനങ്ങൾ പരിശോധിക്കാനുണ്ട്`,
      previousSection: 'കഴിഞ്ഞ മാസവും സ്ഥിര ചെലവുകളും',
      addExpense: '+ ചെലവ് ചേർക്കൂ',
      reviewSms: 'SMS പരിശോധിക്കൂ',
    },
    transaction: {
      manual: 'മാനുവലായി ചേർത്തത്',
      sms: 'ബാങ്ക് SMS-ൽ നിന്ന് ചേർത്തത്',
      scan: 'Scan & Pay വഴി സ്ഥിരീകരിച്ചത്',
      category: 'വിഭാഗം',
      bucket: 'ബക്കറ്റ്',
      status: 'നില',
      recorded: 'രേഖപ്പെടുത്തി',
      date: 'തീയതി',
      method: 'പെയ്മെന്റ് രീതി',
      source: 'ഉറവിടം',
      attachBill: 'ബിൽ / രസീത് ചേർക്കൂ',
      remove: 'ഇടപാട് നീക്കം ചെയ്യൂ',
      confirmRemove: 'ഈ ചെലവ് നിങ്ങളുടെ പ്ലാനിൽ നിന്ന് നീക്കം ചെയ്യണോ?',
    },
    addExpense: {
      title: 'ചെലവ് ചേർക്കൂ',
      subtitle: 'മാനുവൽ എൻട്രി · രേഖപ്പെടുത്തൽ മാത്രം',
      review: 'ചെലവ് പരിശോധിക്കൂ',
      useVoice: 'പകരം വോയിസ് ഉപയോഗിക്കൂ',
      invalidAmount: '₹0-ൽ കൂടുതൽ ശരിയായ തുക നൽകൂ.',
    },
    voiceScreen: {
      title: 'വോയിസ് എൻട്രി',
      subtitle: 'തുകയും എന്തിനാണെന്നും പറയൂ.',
      example: '“200 രൂപ ചായയ്ക്ക്”',
      hint: 'Speak അമർത്തി തുകയും വിവരവും പറയൂ.',
      speakNow: 'സംസാരിക്കൂ',
      listening: 'കേൾക്കുന്നു…',
      callout: 'വിവരങ്ങൾ പരിശോധിച്ച് സേവ് ചെയ്യുന്നത് വരെ ഒന്നും ചേർക്കില്ല.',
      reviewParsed: 'ചെലവ് പരിശോധിക്കൂ',
      enterManual: 'കൈകൊണ്ട് ചേർക്കൂ',
    },
    expenseConfirm: {
      title: 'ചെലവ് പരിശോധിക്കൂ',
      subtitle: 'സേവ് ചെയ്യും മുമ്പ് വിവരങ്ങൾ ഉറപ്പാക്കൂ.',
      amount: 'തുക',
      item: 'വിവരം',
      bucket: 'ബക്കറ്റ്',
      method: 'രീതി',
      dailyLabel: 'ദിവസേന ചെലവിടാവുന്നത്',
      save: 'ചെലവ് സേവ് ചെയ്യൂ',
      edit: 'തിരുത്തൂ',
    },
    calendarScreen: {
      title: 'ക്യാഷ്-ഫ്ലോ കലണ്ടർ',
      legendPlanned: 'പ്ലാൻ ചെയ്തവ',
      legendToday: 'ഇന്ന്',
      thisMonth: 'ഈ മാസത്തെ ഇവന്റുകൾ',
      manageReminders: 'ഓർമ്മപ്പെടുത്തലുകൾ ക്രമീകരിക്കൂ',
      salaryEvent: 'ശമ്പള ദിവസം',
    },
    billsScreen: {
      title: 'ബില്ലുകളും EMI-കളും',
      subtitle: 'വരാനിരിക്കുന്ന സ്ഥിര ചെലവുകളും ഓർമ്മപ്പെടുത്തലുകളും.',
      monthlyTotal: 'മാസത്തെ സ്ഥിര ചെലവുകൾ',
      addCost: '+ സ്ഥിര ചെലവ് ചേർക്കൂ',
      prefs: 'നോട്ടിഫിക്കേഷൻ ക്രമീകരണങ്ങൾ',
      none: 'സ്ഥിര ചെലവുകളൊന്നും ചേർത്തിട്ടില്ല.',
    },
    streakScreen: {
      title: 'ചെലവ് ശീലങ്ങൾ',
      subtitle: 'സമ്മർദ്ദമില്ലാതെ നല്ല ശീലം വളർത്തൂ.',
      heroLabel: 'ബജറ്റ് സ്ട്രീക്ക്',
      days: (n: number) => `${n} ദിവസം`,
      withinAllowance: 'ദിവസേന പരിധിക്കുള്ളിൽ',
      thisWeek: 'ഈ സൈക്കിൾ',
      note: 'ബജറ്റ് സ്ട്രീക്കും നോ-സ്പെൻഡ് ദിവസവും വെവ്വേറെ കണക്കാക്കുന്നു.',
      noSpendDays: 'ചെലവില്ലാത്ത ദിവസങ്ങൾ',
      withinBudget: 'ബജറ്റിൽ നിന്നവ',
      loggingDays: 'തുടർച്ചയായ രേഖപ്പെടുത്തൽ',
    },
    planOverview: {
      title: 'നിങ്ങളുടെ പ്ലാൻ',
      monthlyIncome: 'മാസ വരുമാനം',
      fixedCosts: 'സ്ഥിര ചെലവുകൾ',
      reservedFirst: 'ആദ്യം മാറ്റിവെക്കുന്നത്',
      leftToPlan: 'പ്ലാൻ ചെയ്യാൻ ബാക്കി',
      currentRule: 'ഇപ്പോഴത്തെ നിയമം',
      activePill: 'സജീവം',
      changePlan: 'പ്ലാൻ മാറ്റൂ',
      manageInputs: 'വരുമാനവും ചെലവുകളും മാറ്റൂ',
      morePlanning: 'കൂടുതൽ പ്ലാനിംഗ്',
      rulesRow: 'നിയമങ്ങൾ',
      rulesSub: 'താരതമ്യം ചെയ്ത് മാറ്റൂ',
      historyRow: 'പ്ലാൻ ചരിത്രം',
      historySub: 'പഴയതും വരാനിരിക്കുന്നതുമായ മാറ്റങ്ങൾ',
      monthEndRow: 'മാസാവസാന അവലോകനം',
      monthEndSub: 'അവലോകനവും റോളോവറും',
    },
    changeTiming: {
      title: 'എപ്പോൾ തുടങ്ങണം?',
      subtitle: 'ഉറപ്പാക്കുന്നത് വരെ നിലവിലെ പ്ലാൻ തുടരും.',
      now: 'ഇപ്പോൾ തന്നെ',
      nowSub: 'ബാക്കിയുള്ള പണം മാത്രം വീണ്ടും പ്ലാൻ ചെയ്യൂ',
      next: 'അടുത്ത മാസം',
      nextSub: 'ഈ മാസം മാറ്റമില്ലാതെ തുടരൂ',
      future: 'വരാനിരിക്കുന്ന മാസം തിരഞ്ഞെടുക്കൂ',
      futureSub: '12 മാസം വരെ മുന്നോട്ട്',
      chooseRule: 'പുതിയ നിയമം തിരഞ്ഞെടുക്കൂ',
      backPlan: 'പ്ലാനിലേക്ക് തിരികെ',
    },
    historyScreen: {
      title: 'പ്ലാൻ ചരിത്രം',
      subtitle: 'നിങ്ങളുടെ പ്ലാൻ പതിപ്പുകളും വരാനിരിക്കുന്ന മാറ്റങ്ങളും.',
      current: 'നിലവിലെ',
      scheduled: 'ഷെഡ്യൂൾ ചെയ്തത്',
      cancelScheduled: 'ഷെഡ്യൂൾ ചെയ്ത മാറ്റം റദ്ദാക്കൂ',
      changePlan: 'പ്ലാൻ മാറ്റൂ',
      none: 'പ്ലാൻ ചരിത്രം ലഭ്യമല്ല.',
    },
    goalsOverview: {
      title: 'നിങ്ങളുടെ ലക്ഷ്യങ്ങൾ',
      subtitle: 'സാധ്യമാകുന്ന ഒരു ഭാവി പ്ലാൻ ചെയ്യൂ.',
      totalTarget: 'ആകെ ലക്ഷ്യം',
      checkDate: 'ലക്ഷ്യ തീയതി പരിശോധിക്കൂ',
      addGoal: '+ ലക്ഷ്യം ചേർക്കൂ',
      editGoals: 'ലക്ഷ്യം ചേർക്കൂ / മാറ്റൂ',
      viewGoal: 'ലക്ഷ്യം കാണൂ',
      noGoals: 'ലക്ഷ്യങ്ങളൊന്നും ചേർത്തിട്ടില്ല.',
    },
    goalDetail: {
      title: 'ലക്ഷ്യ വിവരങ്ങൾ',
      targetAmount: 'ലക്ഷ്യ തുക',
      savedSoFar: 'ഇതുവരെ സമ്പാദിച്ചത്',
      targetDate: 'ലക്ഷ്യ തീയതി',
      notSet: 'സെറ്റ് ചെയ്തിട്ടില്ല',
      priority: 'മുൻഗണന',
      checkEarlier: 'നേരത്തെയുള്ള തീയതി നോക്കൂ',
      editGoal: 'ലക്ഷ്യം മാറ്റൂ',
      noGoal: 'ലക്ഷ്യങ്ങളിൽ നിന്ന് ഒരെണ്ണം തിരഞ്ഞെടുക്കൂ.',
    },
    goalCheckScreen: {
      title: 'ലക്ഷ്യ തീയതി പരിശോധന',
      subtitle: 'നിലവിലെ പ്ലാൻ ലക്ഷ്യ തീയതിയിൽ എത്തുമോ എന്ന് നോക്കൂ.',
      needed: 'മാസം വേണ്ട തുക',
      current: 'ഇപ്പോഴത്തെ വിഹിതം',
      gap: 'മാസത്തെ കുറവ്',
      onTrack: 'കൃത്യവഴിയിൽ',
      needsChange: 'മാറ്റം വേണം',
      suggestedSplit: 'നിർദ്ദേശിച്ച കസ്റ്റം വിഭജനം',
      dailyFloor: 'ദിവസേന പരിധി',
      met: 'പാലിച്ചു',
      previewFix: 'നിർദ്ദേശം പരിശോധിക്കൂ',
      laterDate: 'ലക്ഷ്യ തീയതി മാറ്റൂ',
      noDatedGoals: 'പരിശോധിക്കാൻ ഏതെങ്കിലും ലക്ഷ്യത്തിന് തീയതി നൽകൂ.',
    },
    goalPreviewScreen: {
      title: 'ലക്ഷ്യ മാറ്റം പരിശോധിക്കൂ',
      subtitle: 'നിർദ്ദേശം · ഉറപ്പാക്കുന്നത് വരെ ഒന്നും മാറില്ല.',
      monthlyContribution: 'മാസത്തെ ലക്ഷ്യ വിഹിതം',
      dailyFloor: 'ദിവസേന പരിധി',
      callout: 'എല്ലാ കണക്കുകളും Go എഞ്ചിനിൽ നിന്നുള്ളതാണ്.',
      apply: 'പുതിയ പ്ലാൻ നടപ്പാക്കൂ',
      keep: 'നിലവിലെ പ്ലാൻ തുടരൂ',
    },
    affordScreen: {
      title: 'വാങ്ങൽ പരിശോധന',
      price: 'വില',
      spendRemaining: 'ബാക്കിയുള്ള ചെലവ് തുക',
      shortfall: 'കുറവ്',
      askAnother: 'മറ്റൊരു ചോദ്യം ചോദിക്കൂ',
      backHome: 'ഹോമിലേക്ക്',
    },
    moreTools: {
      title: 'കൂടുതൽ ടൂളുകൾ',
      subtitle: 'എല്ലാ പ്ലാനിംഗ് ടൂളുകളും ഒരിടത്ത്.',
      everyday: 'ദൈനംദിന പണം',
      planningPlus: 'പ്ലാനിംഗും Plus-ഉം',
      account: 'അക്കൗണ്ട്',
      activity: 'ഇടപാടുകൾ',
      activitySub: 'ചെലവുകളും SMS അവലോകനവും',
      calendarBills: 'കലണ്ടറും ബില്ലുകളും',
      calendarSub: 'വരാനിരിക്കുന്ന ചെലവുകൾ',
      streak: 'ബജറ്റ് സ്ട്രീക്ക്',
      streakSub: 'നല്ല ശീലങ്ങൾ വളർത്തൂ',
      reports: 'റിപ്പോർട്ടുകളും എക്സ്പോർട്ടും',
      reportsSub: 'മാസ റിപ്പോർട്ടും CSV-യും',
      packs: 'പ്ലാൻ പാക്കുകൾ (M11 പ്രിവ്യൂ)',
      packsSub: 'വലിയ പരിപാടികൾക്കുള്ള പ്ലാനർ',
      insights: 'ചെലവ് ഇൻസൈറ്റുകൾ',
      insightsSub: 'Plus · ട്രയൽ സജീവം',
      forecast: 'ക്യാഷ്-ഫ്ലോ പ്രവചനം',
      forecastSub: 'Plus · 6 മാസത്തെ പ്രവചനം',
      subscriptions: 'സബ്സ്ക്രിപ്ഷനുകൾ',
      subscriptionsSub: 'Plus · ആവർത്തിക്കുന്ന ചെലവുകൾ',
      splitBills: 'ബിൽ വിഭജനം',
      splitBillsSub: 'v1-ൽ ഉൾപ്പെടുത്തിയിട്ടില്ല',
      receipts: 'ബില്ലുകളും രസീതുകളും',
      receiptsSub: 'Plus · ഫോട്ടോ സ്റ്റോറേജ് (M13)',
      scanPay: 'Scan & Pay',
      scanPaySub: 'Plus · UPI QR (FR-68)',
      quickAsk: 'Quick Ask ബബിൾ',
      quickAskSub: 'v2-ൽ വരാനിരിക്കുന്നത്',
      pricing: 'PayPlan Plus',
      pricingSub: 'പ്ലാനുകളും ബില്ലിംഗ് പ്രിവ്യൂവും (M12)',
      settings: 'ക്രമീകരണങ്ങൾ',
      settingsSub: 'സ്വകാര്യത, ഭാഷ, ലോക്ക്',
      support: 'സഹായവും പിന്തുണയും',
      supportSub: 'ഓഫ്‌ലൈൻ സഹായ വിവരങ്ങൾ',
      debugScreens: 'Debug: എല്ലാ 75 Mint സ്ക്രീനുകളും',
      debugSub: 'DEV പരിശോധനയ്ക്ക് മാത്രം',
    },
    reports: {
      title: 'റിപ്പോർട്ടുകൾ',
      subtitle: 'നിങ്ങളുടെ കണക്കുകൾ കാണാനും എക്സ്പോർട്ട് ചെയ്യാനും.',
      csvTitle: 'CSV എക്സ്പോർട്ട് (ഫോൺ ഡാറ്റ)',
      excelTitle: 'Excel വർക്ക്ബുക്ക് (.xlsx)',
      pdfTitle: 'മാസാവസാന റിപ്പോർട്ട്',
      openPdf: 'മാസ റിപ്പോർട്ട് തുറക്കൂ',
      detailTitle: 'മാസ റിപ്പോർട്ട്',
      allocation: 'പ്ലാൻ വിഭജനം',
    },
    forecastScreen: {
      title: 'ക്യാഷ്-ഫ്ലോ പ്രവചനം',
      subtitle: 'Plus · എഞ്ചിനിൽ നിന്നുള്ള 6 മാസത്തെ പ്രവചനം',
      projectedTitle: 'പ്രതീക്ഷിക്കുന്ന സമ്പാദ്യം (6 മാസം)',
      callout: 'വരുമാനമോ ചെലവോ മാറുമ്പോൾ പ്രവചനവും മാറും.',
      viewCalendar: 'കലണ്ടർ കാണൂ',
      explorePlus: 'പ്ലാനുകൾ കാണൂ',
    },
    subscriptionsScreen: {
      title: 'സബ്സ്ക്രിപ്ഷനുകൾ',
      subtitle: 'Plus · ആവർത്തിക്കുന്ന ചെലവുകൾ',
      totalLabel: 'പ്രതീക്ഷിക്കുന്ന മാസ തുക',
      none: 'ആവർത്തിക്കുന്ന ചെലവുകളൊന്നും കണ്ടെത്തിയില്ല.',
      callout: 'ഫോണിലെ ചെലവുകളിൽ നിന്നാണ് ഇത് കണ്ടെത്തിയത്.',
    },
    splitBillsScreen: {
      title: 'ബിൽ വിഭജനം',
      subtitle: 'SRS v2.3 പ്രകാരം v1-ൽ ഉൾപ്പെടുത്തിയിട്ടില്ല',
      body: 'വ്യക്തിഗത ദൈനംദിന ബജറ്റിൽ ശ്രദ്ധ കേന്ദ്രീകരിക്കുന്നതിനാൽ സുഹൃത്തുക്കളുമായി ബിൽ പങ്കിടൽ v1-ൽ നിന്ന് ഒഴിവാക്കിയിട്ടുണ്ട്.',
      backTools: 'ടൂളുകളിലേക്ക് മടങ്ങൂ',
    },
    packs: {
      title: 'പ്ലാൻ പാക്കുകൾ',
      subtitle: 'M11 പ്രിവ്യൂ · വലിയ പരിപാടികൾക്കുള്ള ഒറ്റത്തവണ പ്ലാനർ.',
      heroEyebrow: 'അടുത്ത വലിയ ലക്ഷ്യം',
      heroHeadline: 'വലിയ ചെലവുകൾ എളുപ്പത്തിൽ പ്ലാൻ ചെയ്യൂ.',
      heroSub: 'ഒറ്റത്തവണ ₹49–₹99 (1 വർഷം) അല്ലെങ്കിൽ Plus-നോടൊപ്പം സൗജന്യം.',
      comparePlus: 'Plus-മായി താരതമ്യം ചെയ്യൂ',
      dashboardTitle: 'കല്യാണ പ്ലാൻ',
      dashboardSub: 'M11 പ്രിവ്യൂ · ₹99 ഒറ്റത്തവണ · മാതൃക',
      eventBudget: 'ഇവന്റ് ബജറ്റ്',
      paid: 'നൽകിയത്',
      remaining: 'ബാക്കി',
      budgetTitle: 'കല്യാണ ബജറ്റ്',
      paymentsTitle: 'പെയ്മെന്റ് ടൈംലൈൻ',
      vendorsTitle: 'വെൻഡർമാർ',
      contributionsTitle: 'സഹായങ്ങൾ',
      checklistTitle: 'നാഴികക്കല്ലുകൾ',
      whatIfTitle: 'മറ്റൊരു പ്ലാൻ നോക്കൂ',
      backToPack: 'പാക്കിലേക്ക് തിരികെ',
    },
    pricing: {
      title: 'അനുയോജ്യമായത് തിരഞ്ഞെടുക്കൂ',
      subtitle: 'M12 ബില്ലിംഗ് പ്രിവ്യൂ · Google Play ബില്ലിംഗ് ഉടൻ വരുന്നു.',
      freeTitle: 'സൗജന്യം (Free)',
      freePrice: '₹0',
      freeBody:
        'ദൈനംദിന പ്ലാനർ, SMS ട്രാക്കിംഗ്, 1 ലക്ഷ്യം + എമർജൻസി ഫണ്ട്, ഓർമ്മപ്പെടുത്തലുകൾ, 2 മാസത്തെ ചരിത്രം, Ask.',
      continueFree: 'സൗജന്യമായി തുടരൂ',
      packsTitle: 'പ്ലാൻ പാക്കുകൾ',
      packsPrice: '₹49–₹99',
      packsBody:
        'വലിയ പരിപാടികൾക്കുള്ള പ്ലാനർ (1 വർഷം സജീവം), വെൻഡർമാർ, ബിൽ ഫോട്ടോകൾ.',
      browsePacks: 'പാക്കുകൾ കാണൂ (M11)',
      plusTitle: 'PayPlan Plus',
      plusPrice: '₹499/വർഷം',
      plusAlt: 'അല്ലെങ്കിൽ ₹59/മാസം',
      plusBody:
        'എല്ലാ പാക്കുകളും, എൻക്രിപ്റ്റഡ് ബാക്കപ്പ്, പരിധിയില്ലാത്ത ലക്ഷ്യങ്ങൾ, ഇൻസൈറ്റുകൾ, Scan & Pay (30-ദിവസത്തെ ട്രയൽ സജീവം).',
      reviewPlus: 'Plus വിവരങ്ങൾ കാണൂ',
      callout:
        'M12 ബില്ലിംഗ് സജ്ജമാകാത്തതിനാൽ ഇപ്പോൾ ട്രയൽ മോഡിലാണ് പ്രവർത്തിക്കുന്നത്.',
      plusDetailsTitle: 'PayPlan Plus',
      plusDetailsSub: 'സബ്സ്ക്രൈബ് ചെയ്യും മുമ്പ് പരിശോധിക്കൂ (M12 പ്രിവ്യൂ).',
    },
    quickAsk: {
      title: 'Quick Ask',
      subtitle: 'v2-ൽ വരാനിരിക്കുന്നത് · ഫ്ലോട്ടിംഗ് വോയിസ് ബട്ടൺ',
      toggleTitle: 'ഫ്ലോട്ടിംഗ് ബബിൾ ഓണാക്കൂ',
      toggleDetail: 'v2-ൽ മാത്രം ലഭ്യമാകും',
      callout:
        'v2-ൽ Android ഓവർലേ അനുമതി ആവശ്യമായി വരും. ഇപ്പോൾ Ask PayPlan-ൽ എല്ലാ 30 ചോദ്യങ്ങളും ചോദിക്കാം.',
      openAsk: 'Ask PayPlan തുറക്കൂ',
    },
    floorScreen: {
      title: 'ദിവസേന കുറഞ്ഞ ചെലവ് പരിധി',
      subtitle: 'നിയമ നിർദ്ദേശങ്ങളിൽ കുറഞ്ഞ തുക സംരക്ഷിക്കൂ.',
      label: 'ദിവസം കുറഞ്ഞത് (₹)',
      callout:
        'നിർദ്ദേശിക്കുന്ന വിഭജനം ഈ പരിധിക്ക് താഴെയായാൽ പകരം പിന്നീടുള്ള തീയതി കാണിക്കും.',
      save: 'പരിധി സേവ് ചെയ്യൂ',
    },
    ignoredScreen: {
      title: 'ഒഴിവാക്കൽ നിയമങ്ങൾ',
      subtitle: 'ഒഴിവാക്കിയവ പ്ലാനിനെ ബാധിക്കില്ല.',
      none: 'ഒഴിവാക്കൽ നിയമങ്ങളൊന്നും ഇതുവരെ ഇല്ല.',
      remove: 'നിയമം നീക്കൂ',
      reviewSms: 'SMS പരിശോധിക്കൂ',
    },
    widgetScreen: {
      title: 'ഹോം വിജറ്റ്',
      subtitle: 'ഇന്നത്തെ സുരക്ഷിത തുക വിജറ്റ് പ്രിവ്യൂ.',
      heroEyebrow: 'PayPlan · ഇന്ന് ചെലവഴിക്കാം',
      callout:
        'Android ഹോം സ്ക്രീൻ വിജറ്റ് പിക്കറിൽ നിന്ന് ചേർക്കാം. ആപ്പ് ലോക്കിൽ തുക മറയ്ക്കും.',
      refresh: 'വിജറ്റ് പുതുക്കൂ',
      refreshed: 'വിജറ്റ് വിവരങ്ങൾ പുതുക്കി.',
      lockedHidden: 'ആപ്പ് ലോക്ക് ഓണായിരിക്കുമ്പോൾ തുക മറയ്ക്കും.',
      unavailableHidden: 'ഇന്നത്തെ തുക കാണിക്കാൻ സജീവമായ പ്ലാൻ തുറക്കൂ.',
    },
    lockScreen: {
      title: 'ആപ്പ് ലോക്ക്',
      subtitle: 'നിങ്ങളുടെ പണ വിവരങ്ങൾ സുരക്ഷിതമാക്കൂ.',
      toggleLabel: 'ഫോൺ ലോക്ക് ഉപയോഗിക്കൂ',
      toggleDetail: 'വിരലടയാളം, ഫേസ് അല്ലെങ്കിൽ PIN',
      callout:
        'ഫോണിൽ സ്ക്രീൻ ലോക്ക് ഇല്ലെങ്കിൽ ആദ്യം Android ക്രമീകരണത്തിൽ സെറ്റ് ചെയ്യൂ.',
      openDeviceSettings: 'ഫോൺ സെക്യൂരിറ്റി ക്രമീകരണങ്ങൾ',
      previewLocked: 'ലോക്ക് സ്ക്രീൻ കാണൂ',
    },
    backupScreen: {
      title: 'ബാക്കപ്പും റീസ്റ്റോറും',
      subtitle: 'M10 സെർവർ · എൻഡ്-ടു-എൻഡ് എൻക്രിപ്റ്റഡ്',
      cloudLabel: 'ക്ലൗഡ് ബാക്കപ്പ്',
      cloudStatus:
        'ഇപ്പോൾ ബന്ധിപ്പിച്ചിട്ടില്ല (M10 ബാക്കെൻഡ് കാത്തിരിക്കുന്നു)',
      offPill: 'ഓഫ്',
      callout:
        'ബാക്കപ്പ് ഫോണിൽ തന്നെ എൻക്രിപ്റ്റ് ചെയ്ത ശേഷമേ അയക്കൂ. അഡ്മിൻമാർക്ക് കാണാൻ കഴിയില്ല.',
    },
    privacyScreen: {
      title: 'സ്വകാര്യതയും ഡാറ്റയും',
      subtitle: 'നിങ്ങളുടെ വിവരങ്ങൾ നിങ്ങളുടെ നിയന്ത്രണത്തിൽ.',
      localLabel: 'ഫോണിലെ ഡാറ്റ',
      localDetail: 'SQLCipher + Keystore കീ ഉപയോഗിച്ച് എൻക്രിപ്റ്റ് ചെയ്തത്',
      exportLabel: 'ഡാറ്റ എക്സ്പോർട്ട് ചെയ്യൂ',
      exportDetail: 'CSV അല്ലെങ്കിൽ Excel ആയി പങ്കിടൂ',
      deleteLabel: 'ഫോൺ ഡാറ്റ മായ്ക്കൂ',
      deleteDetail: 'ഈ ഫോണിലെ PayPlan വിവരങ്ങൾ നീക്കം ചെയ്യൂ',
      callout:
        'PayPlan ഒരിക്കലും നിങ്ങളുടെ വിവരങ്ങൾ വിൽക്കുകയോ പരസ്യമാക്കുകയോ ഇല്ല.',
    },
    deleteScreen: {
      title: 'ഡാറ്റ മായ്ക്കണോ?',
      subtitle:
        'ഈ ഫോണിലെ ഡാറ്റ മായ്ക്കുകയോ നിങ്ങളുടെ PayPlan അക്കൗണ്ട് എന്നെന്നേക്കുമായി ഇല്ലാതാക്കുകയോ ചെയ്യാം.',
      warning:
        'ഫോണിലെ എൻക്രിപ്റ്റഡ് ഡാറ്റാബേസ്, ചെലവുകൾ, പ്ലാനുകൾ എന്നിവ എന്നെന്നേക്കുമായി മായ്ക്കും. നിങ്ങളുടെ PayPlan അക്കൗണ്ട് ഇതിൽ നിന്നും വേറിട്ടതാണ്.',
      localTitle: 'ഈ ഫോണിലെ ലോക്കൽ ഡാറ്റ മായ്ക്കൂ',
      typeHint: 'ഉറപ്പാക്കാൻ DELETE എന്ന് ടൈപ്പ് ചെയ്യൂ',
      confirmBtn: 'എല്ലാ ഫോൺ ഡാറ്റയും മായ്ക്കൂ',
      cancelBtn: 'വേണ്ട',
      serverTitle: 'PayPlan അക്കൗണ്ട് ഇല്ലാതാക്കൂ',
      serverSubtitle:
        'നിങ്ങളുടെ ബാക്കെൻഡ് അക്കൗണ്ടും സൈൻ-ഇൻ വിവരങ്ങളും എന്നെന്നേക്കുമായി നീക്കം ചെയ്യും.',
      serverWarning:
        'നിങ്ങളുടെ ഇമെയിൽ, പാസ്‌വേഡ്, Google ലിങ്ക്, സജീവ സെഷനുകൾ എന്നിവ ഉടനടി നീക്കം ചെയ്യും. ബാക്കപ്പ് വിവരങ്ങൾ 30 ദിവസത്തിനുള്ളിൽ (DPDP നിയമം) പൂർണ്ണമായും മായ്ക്കും.',
      proofMethodLabel: 'സ്ഥിരീകരിക്കേണ്ട രീതി',
      proofPassword: 'നിലവിലെ പാസ്‌വേഡ്',
      proofGoogle: 'Google സൈൻ ഇൻ',
      googleProofHint:
        'തുടരുമ്പോൾ നിങ്ങളുടെ ലിങ്ക് ചെയ്ത Google അക്കൗണ്ട് ഉപയോഗിച്ച് സ്ഥിരീകരിക്കേണ്ടതുണ്ട്.',
      confirmServerCheck:
        'ഇത് എന്റെ PayPlan അക്കൗണ്ട് എന്നെന്നേക്കുമായി ഇല്ലാതാക്കുമെന്ന് സമ്മതിക്കുന്നു',
      wipeLocalCheck:
        'ഈ ഫോണിൽ സൂക്ഷിച്ചിട്ടുള്ള സാമ്പത്തിക വിവരങ്ങളും മായ്ക്കൂ',
      serverConfirmBtn: 'PayPlan അക്കൗണ്ട് ഇല്ലാതാക്കൂ',
      successTitle: 'അക്കൗണ്ട് ഇല്ലാതാക്കൽ രേഖപ്പെടുത്തി',
      successBody:
        'നിങ്ങളുടെ PayPlan അക്കൗണ്ടും സജീവ സെഷനുകളും നീക്കം ചെയ്തു. ബാക്കി വിവരങ്ങൾ 30 ദിവസത്തിനുള്ളിൽ പൂർണ്ണമായും മായ്ക്കും.',
      ticketLabel: 'അഭ്യർത്ഥന ഐഡി',
      dueAtLabel: 'പൂർത്തിയാകുന്ന തീയതി',
      localPreservedNotice:
        'ഈ ഫോണിലെ നിങ്ങളുടെ ഓഫ്‌ലൈൻ സാമ്പത്തിക വിവരങ്ങൾ സുരക്ഷിതമായി നിലനിർത്തി.',
      localWipedNotice: 'ഈ ഫോണിലെ നിങ്ങളുടെ സാമ്പത്തിക വിവരങ്ങളും മായ്ച്ചു.',
      doneBtn: 'ശരി',
      errors: {
        confirm_required: 'അക്കൗണ്ട് ഇല്ലാതാക്കാൻ സമ്മതം ഉറപ്പാക്കൂ.',
        password_required: 'നിലവിലെ പാസ്‌വേഡ് നൽകൂ.',
        invalid_credentials: 'നിലവിലെ പാസ്‌വേഡ് തെറ്റാണ്.',
        google_failed: 'Google സ്ഥിരീകരണം നടന്നില്ല. വീണ്ടും ശ്രമിക്കൂ.',
        account_blocked: 'ഈ അക്കൗണ്ട് ബ്ലോക്ക് ചെയ്തിരിക്കുകയാണ്.',
        validation_error: 'നൽകിയ വിവരങ്ങൾ പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
        rate_limited: (seconds?: number) =>
          seconds && seconds > 0
            ? `വളരെയധികം ശ്രമങ്ങൾ. ${seconds} സെക്കൻഡിന് ശേഷം വീണ്ടും ശ്രമിക്കൂ.`
            : 'വളരെയധികം ശ്രമങ്ങൾ. അല്പം കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ.',
        network: 'കണക്ഷൻ ഇല്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.',
        service_unavailable: 'അക്കൗണ്ട് ഇല്ലാതാക്കൽ സേവനം ഇപ്പോൾ ലഭ്യമല്ല.',
        unauthorized:
          'നിങ്ങളുടെ സെഷൻ അവസാനിച്ചു. അക്കൗണ്ട് ഇല്ലാതാക്കാൻ വീണ്ടും സൈൻ ഇൻ ചെയ്യൂ.',
        unknown: 'അക്കൗണ്ട് ഇല്ലാതാക്കാനായില്ല. വീണ്ടും ശ്രമിക്കൂ.',
      },
    },
    supportScreen: {
      title: 'എങ്ങനെ സഹായിക്കാം?',
      subtitle: 'ഉത്തരങ്ങളും പ്രധാന ടൂളുകളും.',
      howSafe: 'ഇന്നത്തെ സുരക്ഷിത തുക എങ്ങനെ കാണുന്നു',
      howSafeSub: 'ബാക്കിയുള്ള തുക ÷ ബാക്കിയുള്ള ദിവസങ്ങൾ',
      howSms: 'SMS ട്രാക്കിംഗ് എങ്ങനെ പ്രവർത്തിക്കുന്നു',
      howSmsSub: 'ഫോണിനുള്ളിൽ തന്നെ ബാങ്ക് SMS വായിക്കുന്നു',
      reportSms: 'തരംതിരിക്കാത്ത SMS കാണൂ',
      reportSmsSub: 'കാത്തിരിക്കുന്ന ഇടപാടുകൾ ശരിയാക്കൂ',
      backupRow: 'ബാക്കപ്പ് വിവരങ്ങൾ',
      backupSub: 'M10 എൻക്രിപ്റ്റഡ് ബാക്കപ്പ്',
    },
    debugScreen: {
      title: '01 · Mint 75-സ്ക്രീൻ QA',
      subtitle: 'എല്ലാ 75 സ്ക്രീനുകളും പരിശോധിക്കാൻ DEV ടൂൾ.',
    },
  },
};
