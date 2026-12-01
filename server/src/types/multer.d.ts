// Type declarations for multer 2.x (ESM-only, types not bundled)
declare module 'multer' {
  import { RequestHandler } from 'express';

  interface File {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    destination: string;
    filename: string;
    path: string;
    buffer: Buffer;
  }

  interface Options {
    storage?: any;
    fileFilter?: (
      req: Request,
      file: File,
      cb: (error: Error | null, acceptFile?: boolean) => void
    ) => void;
    limits?: { fileSize?: number };
  }

  interface MulterInstance {
    single(fieldname: string): RequestHandler;
    array(fieldname: string, maxCount?: number): RequestHandler;
  }

  const multer: MulterInstance & {
    (options?: Options): MulterInstance;
    memoryStorage(): any;
  };

  export default multer;
}

declare global {
  namespace Express {
    interface Request {
      file?: import('multer').File;
    }
  }
}
