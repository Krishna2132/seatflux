import http from 'node:http';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/app';

describe('Express application initialization', () => {
  it('exports a configured Express application without starting an HTTP server', async () => {
    vi.resetModules();
    const listenSpy = vi.spyOn(http.Server.prototype, 'listen');

    const { default: freshApp } = await import('../../src/app');

    expect(freshApp).toBeTypeOf('function');
    expect(listenSpy).not.toHaveBeenCalled();
  });

  it('handles HTTP requests via Supertest without binding a port', async () => {
    const response = await request(app).get('/unregistered-route');

    expect(response.status).toBe(404);
  });

  it('parses JSON request bodies and rejects malformed JSON payloads', async () => {
    const response = await request(app)
      .post('/unregistered-route')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
  });
});
