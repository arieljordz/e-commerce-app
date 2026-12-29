// Not 5000 or 5173, so the tests can run while `npm run dev` is running.
export const E2E_PORT = 4310;
export const BASE_URL = `http://localhost:${E2E_PORT}`;
export const API = '/api/v1';

// These accounts exist only in the throwaway in-memory database.
export const PASSWORD = 'a long enough password';
export const ADMIN = { email: 'e2e-admin@example.com', name: 'E2E Admin', password: PASSWORD };

export const SHIPPING_FEE_CENTAVOS = 15000;
