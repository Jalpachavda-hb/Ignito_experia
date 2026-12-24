export interface Lab {
  id: string;
  name?: string;
  title?: string; // Some backends use title instead of name
  description?: string;
  category?: string;
  categoryId?: number | null;
  categoryName?: string | null;
  categoryImage?: string | null;
  categoryDisplayOrder?: number | null;
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced' | string;
  credits?: number;
  duration?: number; // In minutes
  image?: string;
  icon?: string;
  status?: 'Not Started' | 'In Progress' | 'Completed' | 'Paused' | 'Expired' | 'active' | 'inactive';
  semester?: string;
  // Catalog fields (docs/lab-catalog.md), from GET /labs
  level?: string;
  levelLabel?: string;
  levelOrder?: number;
  levelNote?: string;
  kind?: 'container' | 'aws-console' | 'chemistry-virtual' | string;
  topics?: string[];
  notCovered?: string[];
  prerequisites?: string[];
  nextLabs?: string[];
  durationMinutes?: number;
  catalogStatus?: 'ready' | 'new' | 'beta' | 'retired' | string;
  /** Owner access type: FREE labs are started without tokens (the backend re-checks it). */
  labAccessType?: 'FREE' | 'PAID';
  isFree?: boolean;
  [key: string]: any; // Allow other properties from backend
}

export interface LabSession {
  sessionId: string;
  labId: string;
  userId: string;
  status: 'running' | 'starting' | 'stopped' | 'failed';
  message?: string;
  publicIp?: string;
  tools?: {
    jupyter?: { url?: string; enabled?: boolean };
    main?: { url?: string; type?: string };
    [key: string]: any;
  };
}

export interface LabCategory {
  categoryId: number;
  categoryName: string;
  description?: string;
  image?: string;
  displayOrder: number;
  isActive: boolean;
  labCount: number;
}

export type ViewMode = 'grid' | 'list';
export type SortOption = 'Name' | 'Recently Accessed' | 'Credits' | 'Duration';
export type FilterStatus = 'All Labs' | 'In Progress' | 'Completed' | 'Not Started';
