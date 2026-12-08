'use strict';

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function bad(message, status = 400) {
  throw new HttpError(status, message);
}

function str(value, { field = 'value', min = 1, max = 4000, required = true } = {}) {
  if (value === undefined || value === null) {
    if (required) bad(`${field} is required.`);
    return null;
  }
  const out = String(value).trim();
  if (!out) {
    if (required) bad(`${field} is required.`);
    return null;
  }
  if (out.length < min) bad(`${field} must be at least ${min} characters.`);
  if (out.length > max) bad(`${field} must be at most ${max} characters.`);
  return out;
}

function optionalStr(value, opts = {}) {
  return str(value, { ...opts, required: false });
}

function email(value, field = 'email') {
  const out = str(value, { field, min: 5, max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(out)) bad(`${field} must be a valid email address.`);
  return out;
}

function oneOf(value, allowed, field = 'value') {
  const out = String(value || '');
  if (!allowed.includes(out)) bad(`${field} must be one of: ${allowed.join(', ')}.`);
  return out;
}

function isoDate(value, field = 'date', { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) bad(`${field} is required.`);
    return null;
  }
  const out = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out) || Number.isNaN(new Date(`${out}T00:00:00Z`).getTime())) {
    bad(`${field} must be a valid date (YYYY-MM-DD).`);
  }
  return out;
}

function int(value, field = 'id', { required = true, min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) bad(`${field} is required.`);
    return null;
  }
  const out = Number(value);
  if (!Number.isInteger(out) || out < min || out > max) bad(`${field} must be an integer.`);
  return out;
}

function optionalInt(value, opts = {}) {
  return int(value, opts.field || 'id', { ...opts, required: false });
}

function bool(value, field = 'value') {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  bad(`${field} must be true or false.`);
  return false;
}

function pagination(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = { HttpError, bad, str, optionalStr, email, oneOf, isoDate, int, optionalInt, bool, pagination, today };
