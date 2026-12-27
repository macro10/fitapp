import axios from "axios";
import { reportApiError } from "./utils/healthSignals";

const api = axios.create({
  baseURL: `${process.env.REACT_APP_API_URL}/api/`,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// 401s from these mean bad credentials, not an expired token: let them reach the caller.
const AUTH_ENDPOINTS = ["login/", "login/refresh/", "register/"];
const isAuthRequest = (config) => AUTH_ENDPOINTS.includes((config?.url || "").replace(/^\//, ""));

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    reportApiError(error); // health signals: network failures and 5xx only; never throws
    const originalRequest = error.config;
    if (error.response && error.response.status === 401 && !originalRequest._retry && !isAuthRequest(originalRequest)) {
      if (isRefreshing) {
        return new Promise(function (resolve, reject) {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers["Authorization"] = "Bearer " + token;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;
      const refreshToken = localStorage.getItem("refresh");
      try {
        const res = await axios.post(`${process.env.REACT_APP_API_URL}/api/login/refresh/`, {
          refresh: refreshToken,
        });
        const newToken = res.data.access;
        localStorage.setItem("token", newToken);
        api.defaults.headers.common["Authorization"] = "Bearer " + newToken;
        processQueue(null, newToken);
        return api(originalRequest);
      } catch (err) {
        processQueue(err, null);
        localStorage.removeItem("token");
        localStorage.removeItem("refresh");
        window.location.href = "/auth";
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export default api;