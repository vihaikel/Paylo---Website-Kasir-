async function request(method, path, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error('Tidak dapat terhubung ke server. Pastikan server kasir sedang berjalan.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(data?.error || `Permintaan gagal (kode ${response.status}).`);
  }
  return data;
}

export const api = {
  getMenus({ availableOnly = false } = {}) {
    return request('GET', availableOnly ? '/menus?available=true' : '/menus');
  },
  createMenu(payload) {
    return request('POST', '/menus', payload);
  },
  updateMenu(id, payload) {
    return request('PUT', `/menus/${id}`, payload);
  },
  deleteMenu(id) {
    return request('DELETE', `/menus/${id}`);
  },
  getTodaySummary() {
    return request('GET', '/dashboard/today');
  },
  getTransactions({ date, limit } = {}) {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (limit) params.set('limit', String(limit));
    const query = params.toString();
    return request('GET', `/transactions${query ? `?${query}` : ''}`);
  },
  createTransaction(payload) {
    return request('POST', '/transactions', payload);
  },
  getMonthlyReport(month) {
    return request('GET', `/reports/monthly?month=${encodeURIComponent(month)}`);
  },
  getWeeklyReport(date) {
    return request('GET', `/reports/weekly?date=${encodeURIComponent(date)}`);
  },
  monthlyReportPdfUrl(month) {
    return `/api/reports/monthly/pdf?month=${encodeURIComponent(month)}`;
  },
};
