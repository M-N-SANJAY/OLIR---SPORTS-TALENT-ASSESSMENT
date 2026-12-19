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
  BilateralTakeoffQuality,
  JumpHeightConfidence,
  JumpLimitingFactor,
  VerticalJumpCalibrationBlockReason,
  VerticalJumpPhase,
  VerticalJumpReasonCode,
} from '../exercises/verticalJump/verticalJumpTypes'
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
  navWorkout: string
  navResults: string
  exerciseLabel: string
  exerciseSquat: string
  exerciseSitup: string
  exerciseVerticalJump: string
  loadingExercise: string
  loadingVerticalJump: string
  heroTitle: string
  heroLead: string
  situpHeroTitle: string
  situpHeroLead: string
  vjumpHeroTitle: string
  vjumpHeroLead: string
  vjumpUnlimitedOnlyNote: string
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
  vjumpViewpointGate: string
  vjumpCalibrationTitle: string
  vjumpCalibrationHint: string
  vjumpCalibrationBlockReasons: Record<
    Exclude<VerticalJumpCalibrationBlockReason, null>,
    string
  >
  vjumpFlightGaugeLabel: string
  vjumpEstimatedHeightLabel: string
  vjumpBestHeightLabel: string
  vjumpMeanHeightLabel: string
  vjumpFlightDurationLabel: string
  vjumpBestFlightLabel: string
  vjumpConfidenceLabel: string
  vjumpCameraTiltLabel: string
  vjumpCountdownLabel: string
  vjumpCountdownGo: string
  vjumpEqualHeightNote: string
  vjumpEqualHeightWarnNote: string
  vjumpNoScoredHeightNote: string
  vjumpScoredCountLabel: string
  vjumpLimitingFactorsLabel: string
  vjumpTakeoffKneeLabel: string
  vjumpLandingKneeLabel: string
  vjumpBilateralLabel: string
  vjumpBilateralLabels: Record<BilateralTakeoffQuality, string>
  vjumpConfidenceLevels: Record<JumpHeightConfidence, string>
  vjumpLimitingFactorNotes: Record<JumpLimitingFactor, string>
  vjumpTakeoffTsLabel: string
  vjumpApexTsLabel: string
  vjumpLandingTsLabel: string
  vjumpEvidenceApexFrameTitle: string
  vjumpEvidenceSeekApexBtn: string
  vjumpOpeningPartialSkippedNote: string
  phases: Record<SquatPhase, string>
  situpPhases: Record<SitupPhase, string>
  vjumpPhases: Record<VerticalJumpPhase, string>
  reasons: Record<RepReasonCode, string>
  situpReasons: Record<SitupReasonCode, string>
  vjumpReasons: Record<VerticalJumpReasonCode, string>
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
    vjump_setup_side_view: string
    vjump_calib_ready: string
    vjump_calib_done: string
    vjump_countdown_ready: string
    cue_vjump_headroom: string
    cue_vjump_both_feet: string
    cue_vjump_takeoff_bilateral: string
    cue_vjump_no_tuck: string
    cue_vjump_land_stable: string
  }
  cameraErrors: {
    PERMISSION_DENIED: string
    CAMERA_IN_USE: string
    NO_CAMERA_FOUND: string
    INSECURE_CONTEXT: string
    UNKNOWN: string
    CAMERA_DISCONNECTED: string
  }
  guideTitle: string
  guideTip1: string
  guideTip2: string
  guideTip3: string
  situpGuideTip1: string
  situpGuideTip2: string
  situpGuideTip3: string
  vjumpGuideTip1: string
  vjumpGuideTip2: string
  vjumpGuideTip3: string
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
  vjumpUploadGuideSteps: readonly [string, string, string, string]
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
}
