import axios from 'axios';

// Called when the API answers 401: the sign-in ended or never existed.
let unauthorizedHandler = null;

export const setUnauthorizedHandler = handler => {
  unauthorizedHandler = handler;
};

// An axios client whose calls resolve with the response body itself. Errors keep
// axios's shape: error.response.status and error.response.data ({ errorCode, message }
// for errors the API explains).
export function createAxiosInstance(baseURL, withCredentials = true) {
  const instance = axios.create({
    baseURL,
    withCredentials,
    // The API sets a readable bl_csrf cookie at sign-in and expects it back in
    // this header on every request that changes something.
    xsrfCookieName: 'bl_csrf',
    xsrfHeaderName: 'X-BL-CSRF'
  });

  instance.interceptors.response.use(
    response => response.data,
    error => {
      if (error?.response?.status === 401 && !error.config?.interceptorConfig?.expectsUnauthorized) {
        unauthorizedHandler?.();
      }
      return Promise.reject(error);
    }
  );

  return instance;
}
