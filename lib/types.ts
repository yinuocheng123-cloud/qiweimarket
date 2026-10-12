export type CustomerStage = "new" | "deep_following" | "risk_or_stalled";
export type ReplyMode = "short" | "standard" | "detailed";
export type Channel = "web" | "wecom";
export type AdvisorDomain = "cnas" | "sales" | "generic_sales";
export type SemanticPolarity = "POSITIVE" | "NEGATIVE" | "NEUTRAL" | "UNKNOWN";
export type SemanticSpeechAct = "QUESTION" | "COMPLAINT" | "REQUEST" | "STATUS" | "PRAISE" | "OBJECTION" | "CONFIRMATION" | "FOLLOW_UP" | "UNKNOWN";
export type SemanticBusinessSubject = "PRICE" | "DISCOUNT" | "PAYMENT" | "QUOTE" | "DELIVERY" | "ORDER" | "PURCHASE" | "INVENTORY" | "QUALITY" | "COLOR" | "APPEARANCE" | "CRACK" | "MATERIAL" | "PROCESS" | "PRODUCT" | "COMPANY_CAPABILITY" | "RESPONSIBILITY" | "WARRANTY" | "COMMITMENT" | "SERVICE" | "DECISION" | "HISTORY" | "UNKNOWN";
export type SemanticTemporal = "CURRENT_CASE" | "GENERAL_POLICY" | "PAST_EVENT" | "FUTURE_EXPECTATION" | "UNSPECIFIED";
export type SemanticConfidence = "HIGH" | "MEDIUM" | "LOW";
export type GroundingRequirement = "CUSTOMER_CONTEXT_REQUIRED" | "APPROVED_SOURCE_REQUIRED" | "GENERAL_KNOWLEDGE_ALLOWED" | "CLARIFICATION_REQUIRED";
export type TargetSpecificity = "SPECIFIC_TARGET" | "IMPLIED_TARGET" | "UNKNOWN_TARGET";
export type DeliverySemantic = "URGENCY" | "CURRENT_DELIVERY_DATE" | "GENERAL_LEAD_TIME" | "DELAY_REASON" | "RESOLUTION_TIME";
export type TrustSemantic = "TRUST_CONCERN" | "PAST_PROMISE_FULFILLMENT" | "FUTURE_GUARANTEE";
export type MeaningUnitType =
  | "QUESTION"
  | "REQUEST"
  | "OBJECTION"
  | "CONSTRAINT"
  | "PREFERENCE"
  | "BUSINESS_FACT"
  | "BUSINESS_PRACTICE"
  | "CUSTOMER_EXPERIENCE"
  | "BUSINESS_JUDGMENT"
  | "ECONOMIC_JUDGMENT"
  | "RISK_CONCERN"
  | "REJECTION"
  | "WILLINGNESS"
  | "TRIAL_INTENT"
  | "STATUS"
  | "PRAISE"
  | "COMPLAINT"
  | "FOLLOW_UP"
  | "COMPARISON"
  | "RELATIONSHIP_SIGNAL"
  | "REQUIREMENT"
  | "KNOWLEDGE_QUERY";
export type MeaningModality = "ACTUAL_PAST" | "ACTUAL_CURRENT" | "EXPECTED_FUTURE" | "HYPOTHETICAL" | "CONDITIONAL" | "POSSIBILITY" | "OPINION" | "ESTIMATE" | "UNKNOWN";
export type MeaningSourceType = "CUSTOMER_EXPLICIT" | "CUSTOMER_REPORTED_THIRD_PARTY" | "CUSTOMER_CONTEXT" | "GENERAL_KNOWLEDGE" | "APPROVED_SOURCE";
export type BusinessMeaningFamily =
  | "COMMERCIAL_ECONOMICS"
  | "PROCUREMENT_PRACTICE"
  | "PRODUCTION_PRACTICE"
  | "PRODUCT_REQUIREMENT"
  | "SUPPLIER_CAPABILITY"
  | "QUALITY_RISK"
  | "PROCESS_JUDGMENT"
  | "MATERIAL_KNOWLEDGE"
  | "CUSTOMER_DECISION"
  | "RELATIONSHIP_SIGNAL"
  | "OPERATING_CONTEXT"
  | "DELIVERY_CONTEXT";
export type PropositionTense = "PAST" | "CURRENT" | "FUTURE" | "GENERAL" | "UNKNOWN";
export type PropositionModality = "ACTUAL" | "HYPOTHETICAL" | "CONDITIONAL" | "POSSIBLE" | "OPINION" | "ESTIMATE" | "UNKNOWN";
export type PropositionAttribution = "CUSTOMER_SELF" | "CUSTOMER_COMPANY" | "THIRD_PARTY" | "INDUSTRY" | "SUPPLIER" | "UNKNOWN";
export type SpeakerRole = "CUSTOMER" | "INTERNAL_COMPANY" | "THIRD_PARTY_NARRATOR" | "UNKNOWN";
export type PropositionQuantityKind = "AMOUNT" | "QUANTITY" | "RANGE" | "DURATION" | "PERCENTAGE" | "DIMENSION";
export type PropositionQuantity = {
  text: string;
  kind: PropositionQuantityKind;
  unit: string;
  approximate: boolean;
};
export type CustomerFactStatus = "EXPLICIT_FACT" | "CONTEXT_BOUND_FACT" | "INFERRED_HYPOTHESIS" | "AMBIGUOUS" | "UNKNOWN";
export type RecommendedBehavior =
  | "ANSWER"
  | "ACKNOWLEDGE"
  | "SUMMARIZE"
  | "STRUCTURE"
  | "ASK_CLARIFICATION"
  | "RECORD_FACT"
  | "RECORD_PRACTICE"
  | "RECORD_JUDGMENT"
  | "PROPOSE_NEXT_ACTION"
  | "NO_ACTION"
  | "ARSENAL_RETRIEVAL"
  | "FAIL_CLOSED";
export type BusinessProposition = {
  id: string;
  textSpan: string;
  subject: SemanticBusinessSubject;
  predicate: string;
  object: string;
  qualifier: string;
  condition: string;
  comparison: string;
  temporal: PropositionTense;
  modality: PropositionModality;
  attribution: PropositionAttribution;
  confidence: SemanticConfidence;
  family: BusinessMeaningFamily;
  quantities: PropositionQuantity[];
};
export type EventFrame = {
  id: string;
  sourcePropositionIds: string[];
  textSpan: string;
  actor: string;
  action: string;
  object: string;
  target: string;
  condition: string;
  time: string;
  status: string;
  attribution: PropositionAttribution;
  factStatus: CustomerFactStatus;
  confidence: SemanticConfidence;
};
export type UtteranceUnderstanding = {
  utteranceType: "QUESTION" | "REQUEST" | "STATEMENT" | "INSTRUCTION" | "DIALOGUE" | "FRAGMENT";
  speakerRole: SpeakerRole;
  evidenceSpans: Array<{ id: string; textSpan: string; propositionIds: string[]; confidence: SemanticConfidence }>;
  evidenceCoverage: number;
  events: EventFrame[];
  factStatus: CustomerFactStatus;
  explicitContentSummary: string;
  explicitNeed: string;
  inferredNeed: string;
  uncertainty: string[];
  missingInformation: string[];
  recommendedBehavior: RecommendedBehavior;
  needDecision: "ACTIONABLE" | "NONE" | "CLARIFY";
  actionableNeedConfidence: SemanticConfidence;
  retrievalAuthorized: boolean;
};
export type BusinessImplicationType =
  | "PRICE_RESISTANCE"
  | "PAYMENT_DELIVERY_MISMATCH"
  | "SWITCHING_BARRIER"
  | "SELF_PROCESSING_ADVANTAGE"
  | "INVENTORY_STRATEGY"
  | "ORDER_DEPENDENCY"
  | "TRIAL_OPENNESS"
  | "PRODUCT_CONSTRAINT"
  | "QUALITY_CONTROL_PRIORITY"
  | "AESTHETIC_PRIORITY"
  | "AFTERSALES_RISK"
  | "TRUST_RISK"
  | "ECONOMIC_THRESHOLD"
  | "CAPABILITY_GAP"
  | "COMMUNICATION_FATIGUE"
  | "STRONG_NEGATIVE_STANCE"
  | "SOURCE_PRICE_VARIATION"
  | "BATCH_VALIDATION"
  | "SEPARATE_ACCOUNTING"
  | "APPROVED_SOURCE_NEEDED";
export type KnowledgeRoute = "NONE" | "GENERAL_DOMAIN_KNOWLEDGE" | "ENTERPRISE_CAPABILITY" | "CURRENT_CUSTOMER_FACT" | "HYBRID";

export type MeaningUnit = {
  id: string;
  type: MeaningUnitType;
  subject: SemanticBusinessSubject;
  target: string;
  polarity: SemanticPolarity;
  temporal: SemanticTemporal;
  modality: MeaningModality;
  certainty: SemanticConfidence;
  sourceType: MeaningSourceType;
  family: BusinessMeaningFamily;
  attribution: PropositionAttribution;
  factStatus: CustomerFactStatus;
  quantities: PropositionQuantity[];
  textSpan: string;
  groundingRequirement: GroundingRequirement;
};

export type BusinessImplication = {
  type: BusinessImplicationType;
  subject: SemanticBusinessSubject;
  inference: true;
  certainty: SemanticConfidence;
  basedOnMeaningUnitIds: string[];
};

export type MeaningAnalysis = {
  propositions: BusinessProposition[];
  meaningUnits: MeaningUnit[];
  businessImplications: BusinessImplication[];
  understanding: UtteranceUnderstanding;
  knowledgeRoute: KnowledgeRoute;
  missingSourceSubjects: string[];
  hasActionableMeaning: boolean;
};

export type BusinessReasoningStatement = {
  kind: "FACT" | "JUDGMENT" | "RECOMMENDATION";
  text: string;
  evidenceIds: string[];
};

export type BusinessReasoningQuality = "STRONG" | "ADEQUATE" | "SHALLOW" | "INVALID";

export type BusinessReasoningQualityGate = {
  contractValidity: boolean;
  hasRealSignal: boolean;
  addsBusinessImplication: boolean;
  hasCausalLink: boolean;
  hasDecisionValue: boolean;
  nextActionSpecific: boolean;
  evidenceGrounded: boolean;
  notGeneric: boolean;
  notParaphraseOnly: boolean;
  notOverInterpreted: boolean;
  notFabricated: boolean;
  reasoningQuality: BusinessReasoningQuality;
};

export type BusinessReasoningSignal = {
  summary: string;
  whyItMatters: string;
  evidenceIds: string[];
};

export type BusinessReasoningImplicationV2 = {
  conclusion: string;
  causalBasis: string;
  evidenceIds: string[];
};

export type BusinessReasoningActionV2 = {
  action: string;
  whyNow: string;
  expectedEffect: string;
  evidenceIds: string[];
};

export type BusinessReasoningResult = {
  version: "V2";
  mechanism: string;
  situationSummary: string;
  keySignal: string;
  businessImplication: string;
  risk: string;
  opportunity: string;
  decisionPoint: string;
  priority: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  nextBestAction: string;
  alternativeAction: string;
  noActionReason: string;
  confidence: SemanticConfidence;
  understandingConfidence: SemanticConfidence;
  primarySignal: BusinessReasoningSignal | null;
  secondarySignals: BusinessReasoningSignal[];
  businessImplicationV2: BusinessReasoningImplicationV2 | null;
  primaryDecisionPoint: string | null;
  nextBestActionV2: BusinessReasoningActionV2 | null;
  noActionReasonV2: string | null;
  risks: string[];
  opportunities: string[];
  assumptions: string[];
  quality: BusinessReasoningQualityGate;
  statements: BusinessReasoningStatement[];
};

export type SalesSemanticFrame = {
  polarity: SemanticPolarity;
  speechActs: SemanticSpeechAct[];
  subjects: SemanticBusinessSubject[];
  temporal: SemanticTemporal;
  confidence: SemanticConfidence;
  groundingRequirement: GroundingRequirement;
  targetSpecificity: TargetSpecificity;
  approvedSourceGap: boolean;
  ambiguousReference: boolean;
  deliverySemantics: DeliverySemantic[];
  trustSemantics: TrustSemantic[];
  evidence: string[];
};
export type SalesIntent =
  | "investment_concern"
  | "delay_impact"
  | "pilot_start"
  | "timeline_question"
  | "blocker_question"
  | "ownership_question"
  | "risk_responsibility_question"
  | "warranty_coverage_question"
  | "customer_confirmation_pending"
  | "discount_request"
  | "price_objection"
  | "comparison"
  | "self_supply_comparison"
  | "quality_concern"
  | "color_acceptance"
  | "color_consistency"
  | "stability_concern"
  | "delivery_question"
  | "urgency"
  | "replenishment"
  | "case_request"
  | "historical_fact_question"
  | "unresolved_past_issue"
  | "service_complaint"
  | "negative_feedback"
  | "positive_feedback"
  | "resolution_timeline_question"
  | "ambiguous_reference_question"
  | "delay_cause_question"
  | "material_knowledge_question"
  | "enterprise_profile_question"
  | "commitment_concern"
  | "trust_concern"
  | "existing_supplier"
  | "deferral"
  | "browsing"
  | "quote_request"
  | "sample_request"
  | "material_request"
  | "product_material_question"
  | "meeting_invitation"
  | "customer_material_commitment"
  | "ordinary_inquiry"
  | "procurement_cooperation"
  | "distribution_cooperation"
  | "strategic_cooperation"
  | "decision_maker"
  | "budget_concern"
  | "milestone";

export type SalesSignals = {
  semantic: SalesSemanticFrame;
  meaning: MeaningAnalysis;
  investmentResistance: boolean;
  investmentResistanceType?: "cost" | "timing" | "necessity" | "roi";
  delayIntent: boolean;
  urgencyLevel?: "low" | "medium" | "high";
  pilotIntent: boolean;
  pilotScope?: string;
  timelineIntent: boolean;
  timelineQuestionType?: "overall_duration" | "milestone" | "deadline_feasibility" | "speed";
  blockerIntent: boolean;
  blockerFocus?: "people" | "equipment" | "method" | "system" | "documentation" | "unknown";
  ownershipIntent: boolean;
  riskResponsibilityQuestion: boolean;
  warrantyCoverageQuestion: boolean;
  customerConfirmationPending: boolean;
  discountRequest: boolean;
  priceObjection: boolean;
  comparisonIntent: boolean;
  comparisonTargetKnown: boolean;
  selfSupplyComparison: boolean;
  qualityConcern: boolean;
  orderContinuationConcern: boolean;
  crackingConcern: boolean;
  colorAcceptanceConcern: boolean;
  colorConsistency: boolean;
  stabilityConcern: boolean;
  deliveryIntent: boolean;
  standardDeliveryCycleQuestion: boolean;
  urgencyIntent: boolean;
  urgencyTargetKnown: boolean;
  replenishmentIntent: boolean;
  caseRequest: boolean;
  historicalFactQuestion: boolean;
  unresolvedPastIssue: boolean;
  serviceComplaint: boolean;
  negativeFeedback: boolean;
  positiveFeedback: boolean;
  resolutionTimelineQuestion: boolean;
  ambiguousReferenceQuestion: boolean;
  delayCauseQuestion: boolean;
  materialKnowledgeQuestion: boolean;
  materialQuestionType?: "general_benefit" | "comparison" | "term_definition";
  enterpriseProfileQuestion: boolean;
  enterpriseQuestionType?: "value" | "capability" | "products";
  commitmentConcern: boolean;
  trustConcern: boolean;
  trustConcernInferred: boolean;
  explicitPastIssue: boolean;
  explicitPastColorIssue: boolean;
  existingSupplier: boolean;
  deferralIntent: boolean;
  browseIntent: boolean;
  quoteRequest: boolean;
  sampleRequest: boolean;
  materialRequest: boolean;
  productMaterialQuestion: boolean;
  meetingInvitation: boolean;
  confirmedCustomerFacts: Array<"COLOR_DIFFERENCE_OCCURRED" | "CRACKING_OCCURRED">;
  pendingCustomerItems: string[];
  customerCommitments: string[];
  commercialIntent?: "ordinary_inquiry" | "procurement_cooperation" | "distribution_cooperation" | "strategic_cooperation";
  decisionMakerIntent: boolean;
  decisionPending: boolean;
  budgetConcern: boolean;
  milestoneIntent: boolean;
  genericFallbackTriggered: boolean;
};

export type SalesSignalAnalysis = {
  signals: SalesSignals;
  semantic: SalesSemanticFrame;
  meaning: MeaningAnalysis;
  intents: SalesIntent[];
  evidence: Partial<Record<SalesIntent, string[]>>;
  confidenceHint: "none" | "single" | "combined";
};

export type Customer = {
  id: string;
  businessPackId: string;
  source?: string;
  name: string;
  contact: string;
  enterprise: string;
  stage: CustomerStage;
  coreNeed: string;
  obstacle: string;
  stakeholderRead: string;
  lastCommunication: string;
  risk: string;
  opportunity: string;
  nextAction: string;
  nextFollowUpAt: string;
  lastFollowUpAt: string;
  currentStageId: string;
  stageLabel: string;
  tags: Array<{ id: string; name: string; enabled: boolean }>;
};

export type ArsenalItem = {
  sourceAssetId?: string;
  id: string;
  title: string;
  category: string;
  description: string;
  script: string;
  recommendedScript: string;
  url: string;
  stage: CustomerStage;
  applicableStage?: string;
  audience?: string;
  useScenario?: string;
  nextAction?: string;
  knowledgeReference?: string;
};

export type BusinessPackSummary = { id: string; name: string; enabled: boolean };

export type KnowledgeCitation = {
  sourceId: string;
  name: string;
  type: string;
  contentHash: string;
  location: string;
  excerpt: string;
  score: number;
};

export type AdvisorAnalysis = {
  detectedIntents?: SalesIntent[];
  primaryIntent?: SalesIntent;
  secondaryIntents?: SalesIntent[];
  semanticSignals?: SalesSignals;
  semanticFrame?: SalesSemanticFrame;
  meaningUnits?: MeaningUnit[];
  propositions?: BusinessProposition[];
  businessImplications?: BusinessImplication[];
  businessReasoning?: BusinessReasoningResult;
  understanding?: UtteranceUnderstanding;
  knowledgeRoute?: KnowledgeRoute;
  missingSourceSubjects?: string[];
  customerSandboxSignals?: {
    customerFacts: MeaningUnit[];
    customerPreferences: MeaningUnit[];
    customerConstraints: MeaningUnit[];
    customerConcerns: MeaningUnit[];
    businessPractices: MeaningUnit[];
    decisionSignals: MeaningUnit[];
    relationshipSignals: MeaningUnit[];
    confirmedFacts: Array<{
      type: "COLOR_DIFFERENCE_OCCURRED" | "CRACKING_OCCURRED";
      status: "CONFIRMED";
      label: string;
    }>;
    pendingItems: string[];
    customerCommitments: string[];
    commercialIntent?: SalesSignals["commercialIntent"];
    analysisOnly: true;
    persistentWriteAuthorized: false;
  };
  approvedSourceGap?: boolean;
  signalEvidence?: SalesSignalAnalysis["evidence"];
  signalConfidenceHint?: SalesSignalAnalysis["confidenceHint"];
  summary: string;
  customerState: string;
  realNeed: string;
  relationshipRead: string;
  cooperationStage: string;
  possibility: string;
  risks: string[];
  strategy: string;
  recommendedReply: string;
  replies: Record<ReplyMode, string>;
  recommendedAction: string;
  recommendedArsenalIds: string[];
  recommendedArsenalReasons?: Record<string, string>;
  knowledgeCitations?: KnowledgeCitation[];
  grounding?: {
    enterpriseId: string;
    businessPackId: string;
    customerId: string;
    domain: AdvisorDomain;
    customerSource: "database";
    template: string;
    fallback: string;
    replyPhraseIds: string[];
    arsenalIds: string[];
  };
};

export type BattleRecord = {
  id: string;
  customerId: string;
  operator: string;
  originalCommunication: string;
  analysis: AdvisorAnalysis;
  finalReply: string;
  arsenalIds: string[];
  actionTaken: string;
  nextAction: string;
  followUpAt: string;
  createdAt: string;
};

export type BattleState = {
  enterprise: { id: string; name: string };
  businessPacks: BusinessPackSummary[];
  currentBusinessPack: BusinessPackSummary;
  customers: Customer[];
  arsenal: ArsenalItem[];
  records: BattleRecord[];
};
