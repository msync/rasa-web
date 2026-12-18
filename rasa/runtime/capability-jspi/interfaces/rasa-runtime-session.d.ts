/** @module Interface rasa:runtime/session@0.1.0 **/
export function status(): number;
export function renderHash(): number;
export function evalSource(source: Uint8Array, phaseFlags: number): EvaluationResult;
export function evalSourceWithId(sourceId: string, source: Uint8Array, phaseFlags: number): EvaluationResult;
export function sessionNew(inventoryId: string, sources: Array<SourceEntry>): bigint;
export function sessionFree(session: bigint): void;
export function sessionSetOperationContracts(session: bigint, contracts: Array<OperationContract>): void;
export function sessionEval(session: bigint, source: Uint8Array, phaseFlags: number): EvaluationResult;
export function sessionEvalWithId(session: bigint, sourceId: string, source: Uint8Array, phaseFlags: number): EvaluationResult;
export function sessionReplEval(session: bigint, source: Uint8Array, phaseFlags: number): EvaluationResult;
export function sessionReplEvalGeneric(session: bigint, source: Uint8Array, phaseFlags: number): EvaluationResult;
export function sessionReplTransition(session: bigint, sourceId: string, source: Uint8Array, view: ReplView, phaseFlags: number): ReplTransition;
export function sessionCheck(session: bigint, sourceId: string, source: Uint8Array, phaseFlags: number): CheckedProgramResult;
export function sessionCheckRun(session: bigint, sources: RunSources, policy: RunCheckPolicy, phaseFlags: number): CheckedRunResult;
export function sessionRunChecked(run: CheckedRun, phaseFlags: number): CheckedRunOutcome;
export function inspectSource(source: Uint8Array, options: number): string;
export function syntaxTokens(source: Uint8Array): string;
export interface SourceEntry {
  path: string,
  source: Uint8Array,
}
/**
 * # Variants
 * 
 * ## `"finite"`
 * 
 * ## `"resource-open"`
 * 
 * ## `"resource-use"`
 * 
 * ## `"resource-close"`
 */
export type OperationProtocol = 'finite' | 'resource-open' | 'resource-use' | 'resource-close';
export interface OperationContract {
  id: string,
  protocol: OperationProtocol,
}
export interface PackedResult {
  dtype: string,
  shape: Uint32Array,
  logicalBitExtent: bigint,
  bytes: Uint8Array,
}
export interface EvaluationResult {
  report: string,
  packedResult?: PackedResult,
  completedForms: number,
}
export interface PreparedCode {
  module: Uint8Array,
  artifactId: string,
  functionCount: number,
  codeAbi: string,
  targetReport: string,
}
export interface CheckedProgramResult {
  program: CheckedProgram,
  report: string,
  compilation: bigint,
}
/**
 * # Variants
 * 
 * ## `"implicit"`
 * 
 * ## `"explicit"`
 */
export type RunCheckMode = 'implicit' | 'explicit';
/**
 * # Variants
 * 
 * ## `"dynamic"`
 * 
 * ## `"warn"`
 * 
 * ## `"checked"`
 */
export type RunTypeMode = 'dynamic' | 'warn' | 'checked';
export interface RunCheckPolicy {
  checkMode: RunCheckMode,
  typeMode?: RunTypeMode,
}
export interface RunSource {
  sourceId: string,
  source: Uint8Array,
}
export interface RunSources {
  first: RunSource,
  rest: Array<RunSource>,
}
export interface RunObservation {
  sourceId: string,
  report: string,
}
export type ArgumentShape = ArgumentShapeNil | ArgumentShapeBool | ArgumentShapeNumber | ArgumentShapeString | ArgumentShapeChar | ArgumentShapeKeyword | ArgumentShapeVector | ArgumentShapeMap | ArgumentShapeSet | ArgumentShapeHostCall | ArgumentShapeForm;
export interface ArgumentShapeNil {
  tag: 'nil',
}
export interface ArgumentShapeBool {
  tag: 'bool',
}
export interface ArgumentShapeNumber {
  tag: 'number',
}
export interface ArgumentShapeString {
  tag: 'string',
}
export interface ArgumentShapeChar {
  tag: 'char',
}
export interface ArgumentShapeKeyword {
  tag: 'keyword',
}
export interface ArgumentShapeVector {
  tag: 'vector',
}
export interface ArgumentShapeMap {
  tag: 'map',
}
export interface ArgumentShapeSet {
  tag: 'set',
}
export interface ArgumentShapeHostCall {
  tag: 'host-call',
}
export interface ArgumentShapeForm {
  tag: 'form',
}
export interface CapabilityRequirement {
  callsiteId: number,
  sourceId: string,
  spanStart: bigint,
  spanEnd: bigint,
  capabilityId?: string,
  sourceSymbol?: string,
  argumentShapes: Array<ArgumentShape>,
}
export type CheckedRunResult = CheckedRunResultChecked | CheckedRunResultChecksFailed | CheckedRunResultPhaseFailed;
export interface CheckedRunResultChecked {
  tag: 'checked',
  val: CheckedRun,
}
export interface CheckedRunResultChecksFailed {
  tag: 'checks-failed',
  val: RunObservation,
}
export interface CheckedRunResultPhaseFailed {
  tag: 'phase-failed',
  val: RunObservation,
}
export type CheckedRunOutcome = CheckedRunOutcomeValue | CheckedRunOutcomeFailed;
export interface CheckedRunOutcomeValue {
  tag: 'value',
  val: EvaluationResult,
}
export interface CheckedRunOutcomeFailed {
  tag: 'failed',
  val: EvaluationResult,
}
/**
 * # Variants
 * 
 * ## `"value"`
 * 
 * ## `"diagnostics"`
 * 
 * ## `"evidence"`
 * 
 * ## `"types"`
 * 
 * ## `"checks"`
 * 
 * ## `"plan"`
 */
export type ReplView = 'value' | 'diagnostics' | 'evidence' | 'types' | 'checks' | 'plan';
export type ReplObservation = ReplObservationEvaluated | ReplObservationInspected | ReplObservationPlanned;
export interface ReplObservationEvaluated {
  tag: 'evaluated',
  val: CheckedRunOutcome,
}
export interface ReplObservationInspected {
  tag: 'inspected',
  val: Result<string, string>,
}
export interface ReplObservationPlanned {
  tag: 'planned',
  val: Result<Array<CapabilityRequirement>, string>,
}
export interface ReplTransition {
  namespace: string,
  observation: ReplObservation,
}
export type SessionOpenError = SessionOpenErrorInvalidInventory | SessionOpenErrorSourceFailed;
export interface SessionOpenErrorInvalidInventory {
  tag: 'invalid-inventory',
  val: string,
}
export interface SessionOpenErrorSourceFailed {
  tag: 'source-failed',
  val: string,
}
export type Result<T, E> = { tag: 'ok', val: T } | { tag: 'err', val: E };

export class CheckedProgram {
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  compilation(): bigint;
  prepare(): PreparedCode;
  run(phaseFlags: number): EvaluationResult;
}

export class CheckedRun {
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  observation(): RunObservation;
  requirements(): Array<CapabilityRequirement>;
}
