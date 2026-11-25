// src/store/fyStore.ts
import { create } from 'zustand';
import { apiClient } from '../api';

export interface FinancialYearItem {
  label: string;
  start_date: string;
  end_date: string;
  is_current?: boolean;
}

interface FyStore {
  selectedFy: string;
  currentFy: string;
  availableFys: FinancialYearItem[];
  isLoading: boolean;
  setSelectedFy: (fy: string) => void;
  fetchFinancialYears: () => Promise<void>;
  getDateRange: (fy?: string) => { start_date: string; end_date: string };
}

const STORAGE_KEY = 'raptor_erp_selected_fy';

function computeDefaultFinancialYears(): { current: string; list: FinancialYearItem[] } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  const curStart = month >= 4 ? year : year - 1;

  const currentLabel = `FY ${curStart}-${String(curStart + 1).slice(-2)}`;
  const list: FinancialYearItem[] = [];

  // Next year + current + past 4 years
  for (let i = 1; i >= -4; i--) {
    const y = curStart + i;
    const shortEnd = String(y + 1).slice(-2);
    list.push({
      label: `FY ${y}-${shortEnd}`,
      start_date: `${y}-04-01`,
      end_date: `${y + 1}-03-31`,
      is_current: i === 0,
    });
  }

  return { current: currentLabel, list };
}

const defaults = computeDefaultFinancialYears();
const initialSaved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
const initialFy = initialSaved || defaults.current;

export const useFyStore = create<FyStore>((set, get) => ({
  selectedFy: initialFy,
  currentFy: defaults.current,
  availableFys: defaults.list,
  isLoading: false,

  setSelectedFy: (fy: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, fy);
    }
    set({ selectedFy: fy });
  },

  fetchFinancialYears: async () => {
    set({ isLoading: true });
    try {
      const res: any = await apiClient.request('GET', '/financial-years');
      if (res && res.data) {
        const { current_fy, available_fys } = res.data;
        const formattedList: FinancialYearItem[] = Array.isArray(available_fys)
          ? available_fys.map((f: any) =>
              typeof f === 'string'
                ? {
                    label: f,
                    start_date: `${f.replace(/^FY\s*/, '').split(/[-–]/)[0]}-04-01`,
                    end_date: `${parseInt(f.replace(/^FY\s*/, '').split(/[-–]/)[0], 10) + 1}-03-31`,
                    is_current: f === current_fy,
                  }
                : f
            )
          : get().availableFys;

        set({
          currentFy: current_fy || get().currentFy,
          availableFys: formattedList,
        });
      }
    } catch {
      // Graceful fallback to client-computed defaults
    } finally {
      set({ isLoading: false });
    }
  },

  getDateRange: (targetFy?: string) => {
    const fy = targetFy || get().selectedFy;
    if (fy.toLowerCase() === 'all' || fy.toLowerCase() === 'all time') {
      return { start_date: '2000-01-01', end_date: '2099-12-31' };
    }
    const match = fy.match(/^(?:FY\s*)?(\d{4})[-–](\d{2,4})$/i);
    if (match) {
      const startYear = parseInt(match[1], 10);
      const endYear = match[2].length === 2 ? Math.floor(startYear / 100) * 100 + parseInt(match[2], 10) : parseInt(match[2], 10);
      return {
        start_date: `${startYear}-04-01`,
        end_date: `${endYear}-03-31`,
      };
    }
    const cur = defaults.list.find((f) => f.label === fy);
    if (cur) return { start_date: cur.start_date, end_date: cur.end_date };
    return { start_date: '2026-04-01', end_date: '2027-03-31' };
  },
}));
