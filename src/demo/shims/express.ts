// The small part of Express that server/app.ts uses, called directly instead of over HTTP.
export interface DemoRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
}

export interface DemoReply {
  status: number;
  json: unknown;
}

interface DemoResponse {
  status(code: number): DemoResponse;
  json(value: unknown): DemoResponse;
}

type Next = (err?: unknown) => void;
type Handler = (req: DemoRequest, res: DemoResponse, next: Next) => unknown;
interface Layer {
  method: string | null;
  match: (path: string) => Record<string, string> | null;
  handler: Handler;
}

function matchPrefix(prefix: string): Layer['match'] {
  return (path) => (path === prefix || path.startsWith(`${prefix}/`) ? {} : null);
}

function matchRoute(pattern: string): Layer['match'] {
  const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`);
  return (path) => {
    const found = regex.exec(path);
    if (!found) return null;
    return Object.fromEntries(
      Object.entries(found.groups ?? {}).map(([key, value]) => [key, decodeURIComponent(value)])
    );
  };
}

function createExpress() {
  const layers: Layer[] = [];
  const route =
    (method: string) =>
    (pattern: string, ...handlers: Handler[]) => {
      const match = matchRoute(pattern);
      for (const handler of handlers) layers.push({ method, match, handler });
    };

  return {
    disable: () => {},
    use: (...args: [Handler] | [string, Handler]) => {
      const [match, handler] =
        typeof args[0] === 'string'
          ? [matchPrefix(args[0]), args[1] as Handler]
          : [() => ({}), args[0]];
      layers.push({ method: null, match, handler });
    },
    get: route('GET'),
    post: route('POST'),
    put: route('PUT'),
    patch: route('PATCH'),
    delete: route('DELETE'),

    handle: (request: Omit<DemoRequest, 'params'>) =>
      new Promise<DemoReply>((resolve, reject) => {
        const req: DemoRequest = { ...request, params: {} };
        let status = 200;
        const res: DemoResponse = {
          status(code) {
            status = code;
            return res;
          },
          json(value) {
            // Serialized like a real response, so the UI never shares objects with the store.
            resolve({ status, json: JSON.parse(JSON.stringify(value)) });
            return res;
          },
        };

        const run = (index: number) => {
          for (let i = index; i < layers.length; i += 1) {
            const { method, match, handler } = layers[i];
            const params = method && method !== req.method ? null : match(req.path);
            if (!params) continue;
            req.params = params;
            const next: Next = (err) => (err ? reject(err) : run(i + 1));
            try {
              Promise.resolve(handler(req, res, next)).catch(reject);
            } catch (err) {
              reject(err);
            }
            return;
          }
          reject(new Error(`No handler for ${req.method} ${req.path}`));
        };
        run(0);
      }),
  };
}

export default Object.assign(createExpress, {
  json: (): Handler => (_req, _res, next) => next(),
});
