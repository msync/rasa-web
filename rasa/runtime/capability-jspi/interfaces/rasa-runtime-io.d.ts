/** @module Interface rasa:runtime/io@0.1.0 **/
export function start(request: Request): Operation;
export type Response = ResponseRead | ResponseWrite;
export interface ResponseRead {
  tag: 'read',
  val: Uint8Array,
}
export interface ResponseWrite {
  tag: 'write',
  val: bigint,
}
/**
 * # Variants
 * 
 * ## `"invalid-argument"`
 * 
 * ## `"denied"`
 * 
 * ## `"limit-exceeded"`
 * 
 * ## `"saturated"`
 * 
 * ## `"cancelled"`
 * 
 * ## `"provider-failure"`
 */
export type ErrorKind = 'invalid-argument' | 'denied' | 'limit-exceeded' | 'saturated' | 'cancelled' | 'provider-failure';
export interface Error {
  kind: ErrorKind,
  message: string,
}
export interface FileLocator {
  segments: Array<string>,
}
export interface TcpLocator {
  address: string,
  port: number,
}
export type Locator = LocatorFile | LocatorTcp;
export interface LocatorFile {
  tag: 'file',
  val: FileLocator,
}
export interface LocatorTcp {
  tag: 'tcp',
  val: TcpLocator,
}
export interface Read {
  locator: Locator,
  maxBytes: bigint,
}
export interface Write {
  locator: Locator,
  maxBytes: bigint,
  bytes: Uint8Array,
}
export type Request = RequestRead | RequestWrite;
export interface RequestRead {
  tag: 'read',
  val: Read,
}
export interface RequestWrite {
  tag: 'write',
  val: Write,
}
export type Result<T, E> = { tag: 'ok', val: T } | { tag: 'err', val: E };

export class Operation {
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  poll(): Result<Response, Error> | undefined;
  wait(): Result<Response, Error> | undefined;
  cancel(): void;
}
