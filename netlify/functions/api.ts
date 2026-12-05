import { handleNetlifyApiRequest } from '../../server/netlifyWebHandler';

export const config = {
  path: '/api/*',
};

export default async function handler(req: Request): Promise<Response> {
  return handleNetlifyApiRequest(req);
}
