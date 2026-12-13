# ESARR Developer Contract

## Purpose
ESARR supplies the complete Array surface for Adobe ExtendScript: all ES3 built-ins, the full ES5 set, and ES6+ methods up to findLastIndex. It provides spec-exact behavior, a pure-function facade that works identically in Node, gap-fill installation onto Array.prototype and Array statics, and an optional native acceleration gate for selected methods via the ESARRArray ExternalObject DLL. The accel bundle delivers a self-extracting single-file drop-in that includes the DLL.

## Non-goals
ESARR does not add iterable support to from(), does not make keys/values/entries self-iterable via Symbol.iterator, does not route callback methods or concat/slice/at through the native gate, does not expose provideLib outside tests, does not treat ESARR-runtime.jsx as a standalone loadable file, does not perform network or eval operations, does not run a runtime ES3 syntax checker, and does not make vendor-sync a build side-effect.

## Real commands
- npm run build
- npm run build:accel
- npm run native-build
- npm test
- npm run fuzz
- npm run benchmark
- npm run live-verify
- node esarr-vendor-sync.mjs --check

## Exported runtime methods
The ESARR facade (available after loading the bundle) exports these methods (all take the array-like first):

**Core**
- forEach, map, filter, every, some, reduce, reduceRight, isArray
- indexOf, lastIndexOf, includes, join, reverse, sort
- toSorted, toReversed
- concat, pop, push, shift, slice, splice, toString, unshift
- at, copyWithin, fill, find, findIndex, findLast, findLastIndex, flat, flatMap, from, keys, of, values, with

**Pack-once and gate**
- pack, unpack, unpackInto, packRun, scanPacked, pipe
- capabilities, install, enableNativeGate, disableNativeGate, nativeGateState, bands, setBands, benchmark

## Native error codes
- 10001: bad payload or length mismatch
- 10002: separator too long or internal argument error
- 10003: allocator pool exhausted
- 20: ESABI_ERR_BAD_ARGUMENTS

Gate reason strings include "ExternalObject not available in this engine", "ESARRArray DLL failed to load", smoke-test failures, and "no lane certified".

## Formats
- byte+1 wire: four characters per int32 (units 1-256, NUL-free, surrogate-safe)
- ESInitialize signature string returned by the DLL
- espack manifest (id, version, global, requires, contract, provenance, payloads, capabilities)

## Hard limits
- Wedge cap / band maximum: 48000 elements
- Pack chunk size: 16384 elements
- toLength maximum: 4294967295
- Length sanity cap: 1000000000
- Max elements in native decode: 1000000
- Native pool: 64 MiB
- Join output cap: 48 MiB
- Benchmark sample rejection: outside (0, 10000000)
- Default benchmark: n=2000, iterations=5
- Ping smoke value: 42
- setBands clamps high bound to 48000 and ignores inverted ranges (hi <= lo)

## Agent invariants
Use the runtime build (vendor-esarr-runtime.js) for per-eval injection when only methods are needed. Use the full build when install, capabilities, benchmark, or the gate API is required. Load the accel bundle for a single-file self-extracting DLL that auto-enables the native gate. Call enableNativeGate with a lib obtained from ESPAK.load("ESARRArray") for the espack path. Use scanPacked and packRun only on already-packed payloads. install({forceReplace:true}) replaces even native ES3 methods. isArray never throws on host objects. The default bands keep sort/reverse/join on the engine builtin path; toSorted and toReversed engage the native lane up to the wedge cap. Custom comparefn always uses the pure JSX path. The gate falls back to identical JSX semantics on any mismatch, non-int32 element, hole, or native failure. Do not load the DLL by index 0 in merged espack bundles.

**Version:** 1.2.0.
**License:** GPL-3.0-or-later.
