import { uploadFile } from '../src/lib/files';
const assert = (ok: unknown, message: string) => { if (!ok) throw Error(message); };
const state = globalThis as any;
const instances: any[] = [];
let autoComplete = false;
window.XMLHttpRequest = class {
  status = 200; upload = {} as any; responseText = ''; timeout = 0;
  onload?: () => void; onabort?: () => void; aborted = false;
  open() {} setRequestHeader() {}
  send() {
    instances.push(this);
    this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
    if (autoComplete) setTimeout(() => this.onload?.(), 0);
  }
  abort() { this.aborted = true; this.onabort?.(); }
} as any;
async function expectTimeout(work: Promise<unknown>) {
  try { await work; throw Error('Expected upload timeout'); }
  catch (error) { assert((error as Error).name === 'TimeoutError', 'Upload reports the timeout reason'); }
}
async function test() {
  const file = new File(['memo'], '9533 Memo4.pdf', { type: 'application/pdf' });
  let releaseSession: (value: any) => void = () => {};
  state.uploadSession = () => new Promise(resolve => { releaseSession = resolve; });
  const stages: string[] = [];
  const sessionController = new AbortController();
  const sessionUpload = uploadFile('shared/workbook-memos/9533', file, undefined,
    { signal: sessionController.signal, onStage: stage => stages.push(stage) });
  sessionController.abort(new DOMException('Session stalled', 'TimeoutError'));
  await expectTimeout(sessionUpload);
  assert(stages.join() === 'session' && instances.length === 0, 'Stalled sign-in times out before any transfer');
  releaseSession({ data: { session: { access_token: 'fixture-token' } } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(instances.length === 0, 'Late auth refresh cannot start an abandoned upload');

  state.uploadSession = async () => ({ data: { session: { access_token: 'fixture-token' } } });
  const transferController = new AbortController();
  const progress: number[] = [];
  const transferUpload = uploadFile('shared/workbook-memos/9533', file, pct => progress.push(pct),
    { signal: transferController.signal, onStage: stage => stages.push(stage) });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(instances.length === 1 && progress[0] === 50, 'Transfer reports real byte progress');
  transferController.abort(new DOMException('Transfer stalled', 'TimeoutError'));
  await expectTimeout(transferUpload);
  assert(instances[0].aborted && !progress.includes(100), 'A stalled transfer is stopped without reporting success');

  autoComplete = true;
  const result = await uploadFile('shared/workbook-memos/9533', file, pct => progress.push(pct),
    { signal: new AbortController().signal });
  assert(result.path?.includes('workbook-memos/9533') && progress.at(-1) === 100, 'Successful retry retains normal cloud storage and progress');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Sign-in and transfer timeouts, no late uploads, real byte progress and successful cloud retry.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = error.stack; });
