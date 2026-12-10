import assert from 'node:assert/strict';
import { pageStorageError } from '../src/lib/pageStorageError';

assert.match(pageStorageError({ message: 'new row violates row-level security policy' }).message, /permission/);
assert.match(pageStorageError({ message: 'Forbidden', statusCode: '403' }).message, /permission/);
assert.match(pageStorageError({ message: 'Bucket not found', statusCode: 404 }).message, /set up the form-pages bucket/);
assert.match(pageStorageError({ message: 'Payload too large', statusCode: 413 }).message, /image quality/);
assert.match(pageStorageError({ message: 'Network connection lost' }).message, /Network connection lost/);
assert.doesNotMatch(pageStorageError({ message: 'Network connection lost' }).message, /migration/);
console.log('PASS: page storage errors distinguish permissions, missing bucket, size and network failures.');
