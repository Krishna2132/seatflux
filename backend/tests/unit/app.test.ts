import http from 'node:http';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app';

afterEach(() => vi.unstubAllEnvs());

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

  it('allows only configured frontend origins and handles bearer-token preflights', async () => {
    vi.stubEnv('CORS_ORIGIN', 'http://localhost:5173, https://preview.seatflux.example');
    vi.resetModules();
    const { default: configuredApp } = await import('../../src/app');

    const allowed = await request(configuredApp).options('/api/events')
      .set('Origin', 'https://preview.seatflux.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization, content-type');
    expect(allowed.status).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://preview.seatflux.example');
    expect(allowed.headers['access-control-allow-headers']).toMatch(/authorization/i);
    expect(allowed.headers['access-control-allow-methods']).toMatch(/POST/);
    expect(allowed.headers['access-control-allow-credentials']).toBeUndefined();

    const error = await request(configuredApp).get('/api/events').set('Origin', 'http://localhost:5173');
    expect(error.status).toBe(401);
    expect(error.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(error.headers.vary).toMatch(/origin/i);

    const denied = await request(configuredApp).get('/api/events').set('Origin', 'https://unlisted.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects invalid CORS origin configuration at startup', async () => {
    vi.stubEnv('CORS_ORIGIN', 'https://preview.seatflux.example/path');
    vi.resetModules();
    await expect(import('../../src/app')).rejects.toThrow(/CORS_ORIGIN/);
  });

  it('limits authentication attempts across both routes and resets after the window', async () => {
    vi.resetModules();
    const { default: freshApp } = await import('../../src/app');
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    for (let attempt = 0; attempt < 20; attempt++) {
      const route = attempt % 2 === 0 ? 'login' : 'register';
      const response = await request(freshApp).post(`/api/auth/${route}`).send({});
      expect(response.status).toBe(400);
    }
    const limited = await request(freshApp).post('/api/auth/login').send({});
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('900');
    expect(limited.body).toEqual({ status: 'error', message: 'Too many authentication requests' });

    now += 15 * 60 * 1000;
    const reset = await request(freshApp).post('/api/auth/register').send({});
    expect(reset.status).toBe(400);
  });
});
