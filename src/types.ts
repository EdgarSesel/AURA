export interface MemoryNode {
  id: string;
  type: 'person' | 'project' | 'idea' | 'task' | 'event';
  content: string;
  metadata: any;
  created_at: string;
}

export interface MemoryEdge {
  id: string;
  source_id: string;
  target_id: string;
  relation: 'influences' | 'blocks' | 'depends_on' | 'mentioned_in';
  created_at: string;
}

export interface UsedNode {
  id: string;
  type: string;
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  thought_log?: string[];
  used_nodes?: UsedNode[];
  created_at: string;
}

export interface UserProfile {
  key: string;
  value: string;
  updated_at: string;
}
