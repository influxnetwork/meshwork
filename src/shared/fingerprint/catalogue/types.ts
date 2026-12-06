/** Device definitions: what a maker's file holds. The files are data, in `../definitions`. */
import type { DeviceType } from '../../types';

/** What a device gives about itself over SNMP: its identity (sysObjectID) and its description (sysDescr). */
export interface Reading {
  identity?: string;
  description?: string;
}

/** A reading a definition must recognise, and what the verdict on it must be. */
export interface DefinitionExample extends Reading {
  type?: DeviceType;
  system?: string;
}

/** Whether a definition was seen on a real device or written from the maker's documentation. */
export type DefinitionStatus = 'confirmed' | 'documented';

/** One kind of device or one system of a maker, and how it is told from the rest. */
export interface Definition {
  /** Unique in its file: lower-case words joined by hyphens. */
  id: string;
  /** How the device is named in the reason shown for its type. */
  name: string;
  /**
   * The numbers its identity starts with, counted from the maker's own number: any of them. Left
   * out, every identity of the maker counts.
   */
  identity?: string[];
  /** Regular expressions on the description, case ignored: all of `has`, none of `lacks`. */
  description?: { has?: string[]; lacks?: string[] };
  type?: DeviceType;
  /** The name of the system the device runs. */
  system?: string;
  status: DefinitionStatus;
  /** Where the facts come from. */
  sources: string[];
  examples: DefinitionExample[];
  /** Readings of other devices, of the same maker above all, this definition must not recognise. */
  notClaimed?: Reading[];
}

/** The definitions of one maker, or of one system that runs on any hardware. */
export interface MakerFile {
  maker: string;
  /** The maker's number in the IANA registry of enterprise numbers; left out for a system that runs on any hardware. */
  enterprise?: number;
  definitions: Definition[];
}
