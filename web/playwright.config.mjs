import {defineConfig} from '@playwright/test';
const base=(process.env.WAYFARER_BASE||'/').replace(/\/?$/,'/');
const url='http://127.0.0.1:4197'+base;
export default defineConfig({testDir:'tests',workers:1,timeout:30000,use:{baseURL:url,launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}},webServer:process.env.LIVE_URL?undefined:{command:'node test-server.mjs',url,reuseExistingServer:false},...(process.env.LIVE_URL?{use:{baseURL:process.env.LIVE_URL,launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}}}:{})});
