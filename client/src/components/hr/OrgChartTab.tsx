import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { User2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

interface OrgChartEmployee {
  id: string;
  name: string;
  reporting_manager_id: string | null;
  status: string;
  designation_title: string | null;
  department_name: string | null;
}

interface TreeNode extends OrgChartEmployee {
  children: TreeNode[];
}

function buildTree(employees: OrgChartEmployee[]): TreeNode[] {
  const byId = new Map<string, TreeNode>(employees.map((e) => [e.id, { ...e, children: [] }]));
  const roots: TreeNode[] = [];

  for (const node of byId.values()) {
    const parent = node.reporting_manager_id ? byId.get(node.reporting_manager_id) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function OrgNode({ node }: { node: TreeNode }) {
  return (
    <div className="flex flex-col items-center">
      <div className="flex min-w-[160px] flex-col items-center gap-0.5 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-center">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 text-accent-hover">
          <User2 size={14} />
        </div>
        <p className="text-sm font-medium text-slate-100">{node.name}</p>
        {node.designation_title && <p className="text-xs text-slate-400">{node.designation_title}</p>}
        {node.department_name && <p className="text-xs text-slate-500">{node.department_name}</p>}
      </div>

      {node.children.length > 0 && (
        <>
          <div className="h-4 w-px bg-surface-border" />
          <div className="flex gap-6">
            {node.children.map((child) => (
              <div key={child.id} className="flex flex-col items-center">
                <div className="h-4 w-px bg-surface-border" />
                <OrgNode node={child} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function OrgChartTab() {
  const { data, isLoading } = useQuery<{ employees: OrgChartEmployee[] }>({
    queryKey: ['hr-org-chart'],
    queryFn: async () => (await api.get('/hr/org-chart')).data,
  });

  const roots = useMemo(() => buildTree(data?.employees || []), [data]);

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (roots.length === 0) return <p className="text-sm text-slate-500">No employees to chart yet.</p>;

  return (
    <Card className="overflow-x-auto">
      <div className="flex min-w-max justify-center gap-10 py-4">
        {roots.map((root) => (
          <OrgNode key={root.id} node={root} />
        ))}
      </div>
    </Card>
  );
}
