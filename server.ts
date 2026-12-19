import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin ONLY for cryptographic ID token verification (requires zero IAM)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  decodedUser?: DecodedIdToken;
}

function getConfiguredOwnerEmail(): string {
  return (process.env.OWNER_EMAIL || '').trim().toLowerCase();
}

function isTokenOwner(decoded: DecodedIdToken | undefined): boolean {
  const configuredOwner = getConfiguredOwnerEmail();
  // Fail-closed: if OWNER_EMAIL is not configured on the server, nobody gets owner role
  if (!configuredOwner || !decoded) return false;
  if (decoded.email_verified !== true || typeof decoded.email !== 'string') return false;
  return decoded.email.trim().toLowerCase() === configuredOwner;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    req.decodedUser = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Unauthorized: Invalid authentication token' });
  }
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!isTokenOwner(req.decodedUser)) {
    res.status(403).json({
      error: 'Forbidden: Owner privileges required',
      code: 'OWNER_ACCESS_DENIED',
    });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Server-authoritative session role check (never exposes OWNER_EMAIL to client)
  app.get('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const owner = isTokenOwner(req.decodedUser);
    res.json({
      uid: req.decodedUser!.uid,
      emailVerified: Boolean(req.decodedUser!.email_verified),
      isOwner: owner,
      role: owner ? 'owner' : 'citizen',
    });
  });

  // Strictly guarded Owner Cockpit verification & routes (403 for all non-owners)
  app.get('/api/owner/verify', requireAuth, requireOwner, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      authorized: true,
      uid: req.decodedUser!.uid,
      role: 'owner',
    });
  });

  app.use('/api/owner', requireAuth, requireOwner, (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not Found' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`CITY BANK server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CITY BANK server:', err);
  process.exit(1);
});
