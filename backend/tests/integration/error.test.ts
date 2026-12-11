import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { notFoundMiddleware } from '../../src/middleware/not-found.middleware';

describe('Centralized error handling', () => {
  describe('nonexistent routes on app', () => {
    it('returns HTTP 404 with a consistent JSON error response', async () => {
      const response = await request(app).get('/api/does-not-exist');

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Route not found',
      });
    });

    it('returns HTTP 400 JSON without stack traces for malformed JSON bodies', async () => {
      const response = await request(app)
        .post('/api/health')
        .set('Content-Type', 'application/json')
        .send('{"invalid":');

      const serialized = JSON.stringify(response.body);

      expect(response.status).toBe(400);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Invalid JSON payload',
      });
      expect(serialized).not.toContain('SyntaxError');
      expect(serialized).not.toContain('stack');
    });
  });

  describe('error middleware behavior (isolated test app)', () => {
    function createErrorTestApp() {
      const testApp = express();

      testApp.get('/unexpected-secret-error', () => {
        throw new Error(
          'FATAL: connection failed for postgresql://seatflux:secret_pass@db.internal:5432/seatflux_db',
        );
      });

      testApp.get('/client-error', (_req, _res, next) => {
        const error = Object.assign(new Error('Invalid request parameter'), { statusCode: 400 });
        next(error);
      });

      testApp.get('/non-error-failure', (_req, _res, next) => {
        next('unexpected string failure');
      });

      testApp.use(notFoundMiddleware);
      testApp.use(errorMiddleware);

      return testApp;
    }

    it('returns HTTP 404 JSON for unmatched routes through notFoundMiddleware', async () => {
      const testApp = createErrorTestApp();
      const response = await request(testApp).get('/missing-path');

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Route not found',
      });
    });

    it('returns HTTP 500 JSON without stack traces or sensitive details on unexpected errors', async () => {
      const testApp = createErrorTestApp();
      const response = await request(testApp).get('/unexpected-secret-error');
      const serialized = JSON.stringify(response.body);

      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Internal server error',
      });
      expect(response.body).not.toHaveProperty('stack');
      expect(serialized).not.toContain('secret_pass');
      expect(serialized).not.toContain('postgresql://');
      expect(serialized).not.toContain('db.internal');
    });

    it('preserves explicit 4xx statusCode and safe message without exposing stack traces', async () => {
      const testApp = createErrorTestApp();
      const response = await request(testApp).get('/client-error');

      expect(response.status).toBe(400);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Invalid request parameter',
      });
      expect(response.body).not.toHaveProperty('stack');
    });

    it('handles non-Error values passed to next() with a safe HTTP 500 JSON response', async () => {
      const testApp = createErrorTestApp();
      const response = await request(testApp).get('/non-error-failure');

      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Internal server error',
      });
    });
  });
});
