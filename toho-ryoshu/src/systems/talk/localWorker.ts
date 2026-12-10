// 内蔵AIの計算を画面とは別の作業場（Web Worker）で行い、操作が固まらないようにする
import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
