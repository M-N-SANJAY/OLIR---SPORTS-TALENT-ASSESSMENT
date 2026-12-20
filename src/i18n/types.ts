import type {
  VideoAnalysisStatus,
  VideoCalibrationMode,
  VideoFailureReason,
} from '../analytics/sessionMetrics'
import type {
  SitupCalibrationBlockReason,
  SitupPhase,
  SitupReasonCode,
  SitupRomTier,
} from '../exercises/situp/situpTypes'
import type {
  AgeRangeOption,
  AvatarAccent,
  GenderOption,
  SportInterestPreset,
} from '../profile/athleteProfile'
import type { SessionCompletionStatus } from '../analytics/athleteProfileAnalytics'
import type {
  DepthQuality,
  EvidenceSelectionReason,
  ReadinessGateId,
  RepReasonCode,
  SquatPhase,
  UnscoredEvidenceReason,
  VerificationStatus,
} from '../exercises/types'

export type Language = 'en' | 'ta'

export interface TranslationDictionary {
  brandName: string
  brandSubtitle: string
  privacyBadge: string
  langSwitchLabel: string
  audioOn: string
  audioMuted: string
  audioTonesOnly: string
  audioUnavailableHint: string
  themeDarkLabel: string
  themeLightLabel: string
  themeSwitchToLightAria: string
  themeSwitchToDarkAria: string
  navWorkout: string
  navResults: string
  navProfile: string
  exerciseLabel: string
  exerciseSquat: string
  exerciseSitup: string
  loadingExercise: string
  heroTitle: string
  heroLead: string
  situpHeroTitle: string
  situpHeroLead: string
  modeLabel: string
  modeUnlimited: string
  modeTimed30: string
  modeTimed60: string
  startCamera: string
  stopCamera: string
  testVideoBtn: string
  testVideoNote: string
  loadingModel: string
  btnStart: string
  btnPause: string
  btnResume: string
  btnFinish: string
  btnRecalibrate: string
  btnReset: string
  restartCountHint: string
  btnRetryCamera: string
  btnNewWorkout: string
  validRepsLabel: string
  rejectedLabel: string
  unscoredLabel: string
  timeLeftLabel: string
  elapsedLabel: string
  depthGaugeLabel: string
  calibrationTitle: string
  calibrationHint: string
  readinessTitle: string
  readinessReady: string
  readinessAdjust: string
  gates: Record<ReadinessGateId, string>
  situpViewpointGate: string
  situpCalibrationTitle: string
  situpCalibrationHint: string
  situpCalibrationBlockReasons: Record<Exclude<SitupCalibrationBlockReason, null>, string>
  situpRomGaugeLabel: string
  situpTrunkAngleLabel: string
  situpHipAngleLabel: string
  situpSkRatioLabel: string
  phases: Record<SquatPhase, string>
  situpPhases: Record<SitupPhase, string>
  reasons: Record<RepReasonCode, string>
  situpReasons: Record<SitupReasonCode, string>
  situpRomTiers: Record<SitupRomTier, string>
  cues: {
    setup_move_back: string
    setup_move_closer: string
    setup_frame_full: string
    setup_lighting: string
    setup_ready: string
    calib_done: string
    cue_go_deeper: string
    cue_stand_tall: string
    cue_incomplete_ascent: string
    cue_slow_down: string
    cue_tracking_paused: string
    cue_second_person: string
    countdown_5: string
    countdown_4: string
    countdown_3: string
    countdown_2: string
    countdown_1: string
    session_complete: string
    valid_parallel: string
    valid_below_parallel: string
    waiting_camera: string
    situp_setup_side_view: string
    situp_calib_ready: string
    situp_calib_knees: string
    situp_calib_done: string
    cue_situp_higher: string
    cue_situp_no_bridge: string
    cue_situp_keep_feet_down: string
    cue_situp_control_momentum: string
    cue_situp_return_supine: string
    onboard_welcome: string
    onboard_camera_guide: string
    setup_permission_guide: string
    setup_all_gates_ready: string
    prep_squat_intro: string
    prep_situp_intro: string
    squat_encourage_steady: string
    situp_valid_rep: string
    situp_encourage_steady: string
    results_review_clean: string
    results_review_mixed: string
    results_review_retry: string
  }
  voiceUi: {
    guideBtn: string
    listenSetupBtn: string
    summaryBtn: string
  }
  cameraErrors: {
    PERMISSION_DENIED: string
    CAMERA_IN_USE: string
    NO_CAMERA_FOUND: string
    INSECURE_CONTEXT: string
    UNKNOWN: string
    CAMERA_DISCONNECTED: string
  }
  demoSectionTitle: string
  demoStaticBadge: string
  demoPhase1Label: string
  demoPhase2Label: string
  demoSquatPhase1Desc: string
  demoSquatPhase2Desc: string
  demoSitupPhase1Desc: string
  demoSitupPhase2Desc: string
  demoSvg: {
    squatStartTag: string
    squatHoldTag: string
    squatDistTag: string
    squatTargetTag: string
    squatShallowTag: string
    squatParallelTag: string
    squatBottomCue: string
    squatAria: string
    situpStartTag: string
    situpCamTag: string
    situpTargetTag: string
    situpAngleTag: string
    situpBottomCue: string
    situpAria: string
    compactSquatDist: string
    compactSitupDist: string
    pipSquatAria: string
    pipSitupAria: string
  }
  coachBriefTitle: string
  coachPositioningTitle: string
  coachExecutionTitle: string
  coachMistakesTitle: string
  coachAssessingTitle: string
  squatMistakes: readonly [string, string, string]
  situpMistakes: readonly [string, string, string]
  squatAssessingSummary: string
  situpAssessingSummary: string
  sessionActiveBadge: string
  sessionPausedBadge: string
  countdownFinalLabel: string
  readinessCompactReady: string
  readinessShowChecks: string
  readinessHideChecks: string
  cueRejectedPrefix: string
  formInsightsTitle: string
  formInsightsAllClean: string
  formInsightsNoAttempts: string
  formDistributionAria: string
  guideTitle: string
  guideTip1: string
  guideTip2: string
  guideTip3: string
  situpGuideTip1: string
  situpGuideTip2: string
  situpGuideTip3: string
  telemetryToggle: string
  telemetryNote: string
  delegateLabel: string
  fpsLabel: string
  meanInfLabel: string
  p95InfLabel: string
  availLabel: string
  angleLabel: string
  descentRatioLabel: string
  activeLegLabel: string
  viewpointLabel: string
  resultsTitle: string
  noSessionYet: string
  avgValidDurLabel: string
  fastestValidLabel: string
  slowestValidLabel: string
  consistencyLabel: string
  validOnlyNote: string
  timelineTitle: string
  timelineEmpty: string
  timelineValidLegend: string
  timelineRejectedLegend: string
  timelineUnscoredLegend: string
  repInspectorTitle: string
  repSeqLabel: string
  repOutcomeLabel: string
  repDepthLabel: string
  repDurationLabel: string
  repMinAngleLabel: string
  repConfLabel: string
  repTimestampLabel: string
  repStartTsLabel: string
  repBottomTsLabel: string
  repMaxDepthTsLabel: string
  repAscentTsLabel: string
  repCompletionTsLabel: string
  repFaultTsLabel: string
  repDepthRatioLabel: string
  repQualityLabel: string
  repFastTempoNote: string
  repSlowTempoNote: string
  borderlinePassNote: string
  borderlineShallowNote: string
  depthQualities: Record<DepthQuality, string>
  evidenceOverlayToggle: string
  evidenceTargetLabel: string
  evidenceMeasuredLabel: string
  evidenceSelectionReasons: Record<EvidenceSelectionReason, string>
  unscoredReasons: Record<UnscoredEvidenceReason, string>
  timelinePreviewPinnedHint: string
  timelinePreviewDismissAria: string
  evidenceMaxDepthFrameTitle: string
  evidenceFaultFrameTitle: string
  evidenceVideoPreviewTitle: string
  evidenceSeekMaxDepthBtn: string
  evidenceSeekFaultBtn: string
  evidenceSeekStartBtn: string
  evidenceSeekCompletionBtn: string
  situpRepRomLabel: string
  situpRepPeakElevationLabel: string
  situpRepMinHipAngleLabel: string
  situpRepSkRatioLabel: string
  situpPeakTsLabel: string
  situpReturnTsLabel: string
  situpEvidencePeakFrameTitle: string
  situpEvidenceSeekPeakBtn: string
  situpTargetLabel: string
  situpOpeningPartialSkippedNote: string
  evidenceTimestampsOnlyNote: string
  evidenceLegacyNote: string
  scorecardTitle: string
  athleteNameLabel: string
  athleteNamePlaceholder: string
  provenanceMeasured: string
  provenanceSample: string
  nonMedicalNotice: string
  savedLocalBadge: string
  verificationLabels: Record<VerificationStatus, string>
  historyTitle: string
  historyEmpty: string
  exportJsonBtn: string
  deleteAllBtn: string
  deleteConfirm: string
  deletedToast: string
  confirmLeaveWorkout: string
  draftRecoveredNotice: string
  viewSampleRoadmapNote: string
  uploadBanner: string
  uploadGuideTitle: string
  uploadGuideSteps: readonly [string, string, string, string]
  situpUploadGuideSteps: readonly [string, string, string, string]
  uploadAnalyzingTitle: string
  uploadAnalyzingFrames: string
  uploadCancelBtn: string
  uploadCancelledToast: string
  videoDurationLabel: string
  framesProcessedLabel: string
  poseDetectedLabel: string
  calibrationMethodLabel: string
  analysisStatusLabel: string
  openingPartialSkippedNote: string
  calibrationModes: Record<VideoCalibrationMode, string>
  videoAnalysisStatuses: Record<VideoAnalysisStatus, string>
  videoFailureExplanations: Record<Exclude<VideoFailureReason, null>, string>
  cameraPausedVisibility: string
  cameraFacingLabel: string
  cameraFront: string
  cameraRear: string
  cameraSwitchAria: string
  cameraReleasedBackgroundNotice: string
  cameraReacquiring: string
  pwaUpdateReady: string
  pwaUpdateBtn: string
  outcomes: {
    ACCEPTED_REP: string
    REJECTED_REP: string
    UNSCORED_TRACKING_LOSS: string
  }
  depths: {
    below_parallel: string
    parallel: string
    half: string
    quarter: string
    none: string
  }
  profile: {
    pageTitle: string
    pageSubtitle: string
    localOnlyBadge: string
    workoutRunningBanner: string
    returnToWorkoutBtn: string
    startAssessmentBtn: string
    loadingText: string
    setupTitle: string
    setupLead: string
    editProfileBtn: string
    cancelEditBtn: string
    saveProfileBtn: string
    savingProfileBtn: string
    savedToast: string
    nameRequiredError: string
    saveFailedError: string
    profileUpdatedLabel: string
    displayNameLabel: string
    displayNamePlaceholder: string
    avatarAccentLabel: string
    avatarAccents: Record<AvatarAccent, string>
    ageRangeLabel: string
    ageRangeHint: string
    ageRangeOptions: Record<AgeRangeOption, string>
    genderLabel: string
    genderHint: string
    genderOptions: Record<GenderOption, string>
    genderSelfDescLabel: string
    genderSelfDescPlaceholder: string
    locationLabel: string
    locationPlaceholder: string
    sportInterestsLabel: string
    sportInterestsHint: string
    sportPresets: Record<SportInterestPreset, string>
    customSportPlaceholder: string
    addSportBtn: string
    removeSportAria: string
    athleticGoalsLabel: string
    athleticGoalsPlaceholder: string
    optionalTag: string
    requiredTag: string
    overviewTitle: string
    completedSessionsLabel: string
    interruptedSessionsLabel: string
    totalValidRepsLabel: string
    totalRejectedLabel: string
    totalUnscoredLabel: string
    failedUploadsLabel: string
    metricsSeparationNote: string
    personalRecordsTitle: string
    personalRecordsSub: string
    prNonEquivalenceNote: string
    prEmptyNote: string
    prBestValidRepsLabel: string
    prTiedLabel: string
    prBestConsistencyLabel: string
    prFastestAvgPaceLabel: string
    prMinThreeRepsNote: string
    historyTrendTitle: string
    historyTrendSub: string
    trendEmptyNote: string
    trendSingleSessionNote: string
    trendChartAria: string
    trendYAxisLabel: string
    vsPreviousLabel: string
    vsBestLabel: string
    atPersonalBestLabel: string
    noPreviousComparableNote: string
    deltaValidRepsLabel: string
    deltaAvgPaceLabel: string
    deltaConsistencyLabel: string
    sessionDetailTitle: string
    noSessionSelectedNote: string
    repTimelineTitle: string
    repTimelineAxisTime: string
    repTimelineAxisSequence: string
    repTimelineMissingTsNote: string
    repTimelineMissingDurNote: string
    repTimelineEmptyNote: string
    repTimelineChartAria: string
    repRunningAvgLabel: string
    repCumulativeValidLabel: string
    repDurationUnavailableLabel: string
    formFaultBreakdownTitle: string
    trackingPauseBreakdownTitle: string
    noFaultsRecorded: string
    noTrackingPausesRecorded: string
    squatBelowParallelLabel: string
    squatParallelLabel: string
    squatClearPassLabel: string
    squatBorderlineLabel: string
    squatMeanKneeLabel: string
    squatDeepestKneeLabel: string
    situpFullCountLabel: string
    situpStandardCountLabel: string
    situpMeanRiseLabel: string
    situpBestRiseLabel: string
    situpMeanHipLabel: string
    openVideoEvidenceBtn: string
    historySectionTitle: string
    historyFilterAll: string
    historyFilterModeAll: string
    historyFilterEmpty: string
    historyInspectBtn: string
    sourceWebcamLabel: string
    sourceUploadLabel: string
    completionStatuses: Record<SessionCompletionStatus, string>
    privacyFooterNote: string
    deleteAllHint: string
  }
  nav: {
    home: string
    exercises: string
    progress: string
    profile: string
    settings: string
    mobileExercises: string
    mobileProgress: string
    mobileSettings: string
  }
  home: {
    greetingNamed: string
    greetingDefault: string
    headline: string
    subtitle: string
    startSquatCta: string
    startSitupCta: string
    squatCardDesc: string
    situpCardDesc: string
    exploreAllExercises: string
    latestSessionTitle: string
    openFullScorecard: string
    lifetimeSessionsLabel: string
    lifetimeValidLabel: string
    firstRunTitle: string
    firstRunSubtitle: string
    step1Title: string
    step1Desc: string
    step2Title: string
    step2Desc: string
    step3Title: string
    step3Desc: string
    privacyLine: string
    localOnlyShort: string
    returnToLiveBanner: string
    returnToLiveBtn: string
    viewAnalyticsLink: string
    viewPrivacyLink: string
    personalBestTag: string
  }
  exercisesPage: {
    title: string
    subtitle: string
    activeHeading: string
    activeSub: string
    configureAndStart: string
    modesLabel: string
    cameraRuleLabel: string
    calibrationRuleLabel: string
    squatCameraRule: string
    squatCalibRule: string
    situpCameraRule: string
    situpCalibRule: string
    plannedHeading: string
    plannedNote: string
    plannedBadge: string
    pushupTitle: string
    pushupDesc: string
    shortRunTitle: string
    shortRunDesc: string
    sportsDiscoveryTitle: string
    sportsDiscoveryDesc: string
    leaderboardsTitle: string
    leaderboardsDesc: string
  }
  setupPage: {
    backToExercises: string
    stepLabel: string
    cameraPermNote: string
    readyTitle: string
  }
  liveHud: {
    exitBtn: string
    discardBtn: string
    discardDialogTitle: string
    discardDialogEmptyDesc: string
    discardDialogWithRepsPrefix: string
    discardDialogWithRepsSuffix: string
    discardConfirmBtn: string
    discardKeepBtn: string
    formGuideBtn: string
    flipCameraShort: string
    saveAndExitBtn: string
  }
  resultsExtra: {
    downloadScorecardPngBtn: string
    shareScorecardBtn: string
    scorecardSavedToast: string
    scorecardErrorToast: string
    viewAllHistoryBtn: string
    viewAnalyticsBtn: string
    assessAgainBtn: string
    highlightsTitle: string
  }
  milestones: {
    sectionTitle: string
    emptyHint: string
    personalBestBadge: string
    cleanSetTitle: string
    cleanSetDesc: string
    tempo90Title: string
    tempo90Desc: string
    firstVerifiedTitle: string
    firstVerifiedDesc: string
    volume10Title: string
    volume10Desc: string
    volume25Title: string
    volume25Desc: string
    dualProtocolTitle: string
    dualProtocolDesc: string
    earnedTag: string
    inProgressTag: string
  }
  progressPage: {
    title: string
    subtitle: string
    tabAnalytics: string
    tabHistory: string
    sourceFilterAll: string
    openScorecardBtn: string
    emptyAnalyticsTitle: string
    emptyAnalyticsDesc: string
    chooseExerciseBtn: string
    localDeviceBanner: string
  }
  profileExtra: {
    onboardingCardTitle: string
    onboardingCardDesc: string
    quickCreateBtn: string
    addOptionalDetailsBtn: string
    recentSessionsTitle: string
    viewAllAnalyticsBtn: string
    noRecentSessions: string
    highlightsSummaryTitle: string
  }
  settingsPage: {
    title: string
    subtitle: string
    langAndVoiceTitle: string
    languageRowLabel: string
    voiceRowLabel: string
    voiceStatusLabel: string
    voiceStatusReady: string
    voiceStatusTonesOnly: string
    voiceStatusMuted: string
    voiceDiagnosticsHint: string
    appearanceAndA11yTitle: string
    themeRowLabel: string
    largeTextLabel: string
    largeTextDesc: string
    reducedMotionLabel: string
    reducedMotionDesc: string
    highContrastLabel: string
    highContrastDesc: string
    privacyAndStorageTitle: string
    localOnlyHeadline: string
    privacyBulletRam: string
    privacyBulletClips: string
    privacyBulletNoSync: string
    exportBackupBtn: string
    backupExportedToast: string
    dangerZoneTitle: string
    deleteDialogTitle: string
    deleteDialogDesc: string
    deleteDialogConfirm: string
    scopeAndDisclaimerTitle: string
    adaptedProtocolNotice: string
    pwaStatusTitle: string
    pwaCurrentNote: string
  }
}
