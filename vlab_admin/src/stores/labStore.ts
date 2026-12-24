import { create } from 'zustand';
import { fetchCategories, fetchLabs, fetchSubLabs, updateLabCredits } from '../services/labService';
import { Lab, LabCategory } from '../pages/student/my-labs/types';

/** Level definitions from GET /labs (labels, order, descriptions). Never hard-code these in the UI. */
export interface LabLevelInfo {
  label: string;
  order: number;
  description?: string;
}

interface LabStore {
  labs: Lab[];
  categories: LabCategory[];
  uncategorizedCount: number;
  levels: Record<string, LabLevelInfo>;
  subLabs: Record<string, any>;
  isLoading: boolean;
  categoriesLoading: boolean;
  error: string | null;
  categoriesError: string | null;
  addLab: (lab: Lab) => void;
  updateLab: (updatedLab: Lab) => void;
  deleteLab: (id: string) => void;
  setSubLabs: (labName: string, labs: any[]) => void;
  rechargeLab: (labId: string, newCredits: number) => Promise<void>;
  loadLabs: () => Promise<void>;
  loadCategories: () => Promise<void>;
  loadSubLabs: () => Promise<void>;
}

function normalizeLab(lab: any): Lab {
  const labId = lab?.id || lab?.labId || lab?.LabId || lab?.labCode || lab?.LabCode || lab?.lab_code || (lab?.dbId ? String(lab.dbId) : "") || (lab?._id ? String(lab._id) : "") || "";
  const dynamicPrice = Number(lab?.baseTokenPrice ?? lab?.BaseTokenPrice ?? lab?.pricePer60Tokens ?? lab?.tokenCost ?? lab?.tokenPrice ?? lab?.credits ?? lab?.Credits ?? 100);
  const categoryId = lab?.categoryId != null ? Number(lab.categoryId) : null;
  const categoryName = lab?.categoryName ? String(lab.categoryName) : null;
  return {
    ...lab,
    id: labId,
    labId: labId,
    title: lab?.title || lab?.Title || lab?.name || lab?.Name || 'Unnamed Lab',
    category: categoryName || lab?.category || lab?.Category || 'Other Specialties',
    categoryId,
    categoryName,
    categoryImage: lab?.categoryImage || null,
    categoryDisplayOrder: lab?.categoryDisplayOrder != null ? Number(lab.categoryDisplayOrder) : null,
    durationMinutes: lab?.durationMinutes ?? lab?.DurationMinutes ?? lab?.duration ?? 60,
    credits: lab?.credits ?? lab?.Credits ?? dynamicPrice,
    baseTokenPrice: dynamicPrice,
    pricePer60Tokens: dynamicPrice,
  };
}

export const useLabStore = create<LabStore>((set) => ({
  labs: [],
  categories: [],
  uncategorizedCount: 0,
  levels: {},
  subLabs: {},
  isLoading: false,
  categoriesLoading: false,
  error: null,
  categoriesError: null,
  addLab: (lab) => set((state) => ({ labs: [...state.labs, normalizeLab(lab)] })),
  updateLab: (updatedLab) => set((state) => ({
    labs: state.labs.map((l) => l.id === updatedLab.id ? normalizeLab(updatedLab) : l)
  })),
  deleteLab: (id) => set((state) => ({
    labs: state.labs.filter((l) => l.id !== id)
  })),
  setSubLabs: (labName, labs) => set((state) => ({
    subLabs: { ...state.subLabs, [labName]: labs }
  })),
  rechargeLab: async (labId, newCredits) => {
    try {
      const response = await updateLabCredits(labId, newCredits);
      if (response.success) {
        set((state) => ({
          labs: state.labs.map((l) => l.id === labId ? { ...l, credits: newCredits } : l)
        }));
      }
    } catch (error) {
      console.error('Recharge error:', error);
    }
  },
  loadLabs: async () => {
    set({ isLoading: true, error: null });
  
    try {
      const [labsResponse, subLabsResponse] = await Promise.all([
        fetchLabs(),
        fetchSubLabs().catch(() => ({ subLabs: {} })) // Prevent subLabs from failing the entire fetch
      ]);
  
      const rawLabs = Array.isArray(labsResponse?.labs) ? labsResponse.labs : (Array.isArray(labsResponse) ? labsResponse : []);
      const normalizedLabs = rawLabs.map(normalizeLab);

      set({
        labs: normalizedLabs,
        levels: labsResponse?.levels || {},
        subLabs: subLabsResponse?.subLabs || {},
        isLoading: false,
        error: null
      });
  
    } catch (error: any) {
      set({
        isLoading: false,
        error: error.message || 'Unable to load labs'
      });
    }
  },
  loadCategories: async () => {
    set({ categoriesLoading: true, categoriesError: null });
    try {
      const response = await fetchCategories();
      const rawCategories = Array.isArray(response?.categories) ? response.categories : [];
      set({
        categories: rawCategories.map((c: any) => ({
          categoryId: Number(c.categoryId),
          categoryName: String(c.categoryName),
          description: c.description || '',
          image: c.image || '',
          displayOrder: Number(c.displayOrder) || 0,
          isActive: Boolean(c.isActive),
          labCount: Number(c.labCount) || 0,
        })),
        uncategorizedCount: Number(response?.uncategorizedCount) || 0,
        categoriesLoading: false,
        categoriesError: null,
      });
    } catch (error: any) {
      set({
        categoriesLoading: false,
        categoriesError: error.message || 'Unable to load lab categories',
      });
    }
  },
  loadSubLabs: async () => {
    set({ isLoading: true, error: null });
    try {
      const response = await fetchSubLabs();
      set({ subLabs: response.subLabs || {} });
    } catch (error: any) {
      set({ isLoading: false, error: error.message || 'Unable to load sub-labs' });
    }
  }
}));
