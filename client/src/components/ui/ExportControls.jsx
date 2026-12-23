import { useState } from 'react';
import { Download, FileSpreadsheet, Calendar } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import useToastStore from '../../store/useToastStore';

const ExportControls = ({ onFilterChange, statusFilter = 'ALL', search = '', defaultPeriod = '6months' }) => {
  const [period, setPeriod] = useState(defaultPeriod);
  const [week, setWeek] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [downloading, setDownloading] = useState('');

  const { token } = useAuthStore();
  const { addToast } = useToastStore();
  const apiUrl = import.meta.env.VITE_API_URL;

  const buildQueryString = (extra = {}) => {
    const params = new URLSearchParams();
    params.set('period', period);
    if (week) params.set('week', week);
    if (period === 'custom') {
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
    }
    if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
    if (search && search.trim()) params.set('search', search.trim());
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    return params.toString();
  };

  const applyFilters = (next = {}) => {
    const nextPeriod = next.period ?? period;
    const nextWeek = next.week ?? week;
    const nextStart = next.startDate ?? startDate;
    const nextEnd = next.endDate ?? endDate;
    if (onFilterChange) {
      onFilterChange({
        period: nextPeriod,
        week: nextWeek,
        startDate: nextStart,
        endDate: nextEnd,
      });
    }
  };

  const handleExport = async (format) => {
    setDownloading(format);
    try {
      const qs = buildQueryString({ format });
      const res = await fetch(`${apiUrl}/api/gatepass/export?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        addToast(err?.message || 'Export failed', 'error');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart-warden-ledger-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      addToast(`Exported ${format.toUpperCase()} report`, 'success');
    } catch {
      addToast('Network error during export', 'error');
    } finally {
      setDownloading('');
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/40 p-3 rounded-xl border border-zinc-200 dark:border-dark-border">
      <div className="flex flex-wrap items-center gap-2">
        <Calendar size={16} className="text-primary-600 ml-1" />
        <select
          value={period}
          onChange={(e) => {
            const val = e.target.value;
            setPeriod(val);
            if (val !== 'week') setWeek('');
            applyFilters({ period: val, week: val !== 'week' ? '' : week });
          }}
          className="input-field text-xs py-1.5 w-auto"
        >
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="6months">Last 6 Months</option>
          <option value="custom">Custom Range</option>
        </select>

        <input
          type="week"
          value={week}
          onChange={(e) => {
            const val = e.target.value;
            setWeek(val);
            setPeriod('week');
            applyFilters({ period: 'week', week: val });
          }}
          title="Filter by specific ISO week"
          className="input-field text-xs py-1.5 w-auto"
        />

        {period === 'custom' && (
          <>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                applyFilters({ startDate: e.target.value });
              }}
              className="input-field text-xs py-1.5 w-auto"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                applyFilters({ endDate: e.target.value });
              }}
              className="input-field text-xs py-1.5 w-auto"
            />
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleExport('csv')}
          disabled={!!downloading}
          className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
        >
          <Download size={14} />
          {downloading === 'csv' ? 'Exporting...' : 'Export CSV'}
        </button>
        <button
          type="button"
          onClick={() => handleExport('xlsx')}
          disabled={!!downloading}
          className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
        >
          <FileSpreadsheet size={14} />
          {downloading === 'xlsx' ? 'Exporting...' : 'Export Excel (.xlsx)'}
        </button>
      </div>
    </div>
  );
};

export default ExportControls;
