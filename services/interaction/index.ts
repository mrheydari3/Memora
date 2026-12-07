/**
 * The interaction engine's public surface.
 *
 * Consumers should import from here rather than reaching into a module, so the
 * coordinator can grow without a hundred import sites changing.
 */
export {
  INTERACTION_INTENTS,
  INTERACTION_PRESETS,
  isLocalTarget,
  isOutcomeIntent,
  isSilentIntent,
  type ColourRole,
  type InteractionDescriptor,
  type InteractionEvent,
  type InteractionIntent,
  type InteractionModality,
  type InteractionOutcome,
  type InteractionPermission,
  type InteractionPhase,
  type MotionRecipe,
} from './contract';

export {
  currentProbe,
  describeCapability,
  detectCapability,
  isIosWeb,
  ownerFor,
  type CapabilityInput,
  type HapticCapability,
  type HapticOwner,
  type WebProbe,
} from './capabilities';

export {
  colourRoleFor,
  hasPhysicalCue,
  isReducedMotion,
  normalisePreferences,
  resolveChannels,
  type ChannelDecision,
  type ChannelDecisions,
  type ChannelStatus,
  type FeedbackPreferences,
  type PolicyInput,
  type SuppressionReason,
} from './policy';

export { createDedupe, keyFor, DEDUPE_MAX_ENTRIES, DEDUPE_TTL_MS, type Dedupe } from './dedupe';

export {
  createDiagnostics,
  interactionDiagnostics,
  DIAGNOSTIC_RING_SIZE,
  type ChannelReport,
  type Diagnostics,
  type DiagnosticsSnapshot,
  type DispatchStatus,
  type InteractionCounters,
  type InteractionRecord,
} from './diagnostics';

export { createHapticChannel, silentHapticChannel, type HapticChannel, type HapticDelivery } from './channels/haptic';
export { createMotionChannel, type MotionChannel, type MotionController, type MotionPlay } from './channels/motion';
export { createColourChannel, type ColourChannel, type ColourDelivery, type ColourToken } from './channels/colour';

export {
  createCoordinator,
  type Coordinator,
  type CoordinatorOptions,
  type DeliveryInput,
  type DeliveryResult,
  type InteractionEnvironment,
} from './coordinator';
