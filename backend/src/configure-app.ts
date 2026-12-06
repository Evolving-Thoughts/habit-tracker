import { INestApplication, ValidationPipe } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

/** The largest export file an import takes (docs/data-export.md). */
export const IMPORT_LIMIT_MEGABYTES = 20;

const importParser = json({ limit: `${IMPORT_LIMIT_MEGABYTES}mb` });

/**
 * The import routes take a whole export file as their body, more than the
 * default 100 kB. Only a request from the app's own page gets the larger
 * limit; anything else falls through to the default parser (and the guard).
 * Registered before Nest's own parser, which then leaves the body alone.
 */
function importBodyParser(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'POST' || req.headers.origin !== process.env.FRONTEND_URL)
    return next();
  importParser(req, res, (error?: { type?: string }) => {
    if (!error) return next();
    const tooLarge = error.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 400).json({
      statusCode: tooLarge ? 413 : 400,
      message: tooLarge
        ? `Die Datei ist größer als ${IMPORT_LIMIT_MEGABYTES} MB und lässt sich nicht importieren.`
        : 'Die Datei ist kein gültiges JSON und lässt sich nicht importieren.',
    });
  });
}

export function configureApp(app: INestApplication): void {
  app.enableCors({
    credentials: true,
    origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  });

  app.use('/import', importBodyParser);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
