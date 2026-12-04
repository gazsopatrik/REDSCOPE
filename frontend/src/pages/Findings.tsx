import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSearch, Filter } from 'lucide-react';
import { getAllProjects, getFindings } from '../api/client';
import { Project, Finding, FindingStatus } from '../types';
import { filterFindings, findingStatusLabels, sortFindings, findingSortLabels, type FindingSort } from '../utils/findings';

export const FindingsPage: React.FC = () => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<FindingStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<FindingSort>('risk_desc');

  const { data: projects = [], isLoading: projectsLoading, isError: projectsError, error: projectsFetchError, refetch: refetchProjects } = useQuery<Project[]>({
    queryKey: ['projects'],
    queryFn: getAllProjects,
  });

  const activeProjectId = selectedProjectId || (projects[0]?.id ?? '');

  const { data: findings = [], isLoading, isError, refetch } = useQuery<Finding[]>({
    queryKey: ['findings', activeProjectId],
    queryFn: () => (activeProjectId ? getFindings(activeProjectId) : Promise.resolve([])),
    enabled: !!activeProjectId,
  });

  const filteredFindings = sortFindings(filterFindings(findings, severityFilter, searchQuery, statusFilter), sortOrder);

  return (
    <div className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>Vulnerability Findings</h1>
          <p style={{ color: 'var(--text-secondary)' }}>Review stored findings by risk, confidence, and status. Candidate findings require applicability review.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="findings-project" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Project:</label>
          <select
            id="findings-project"
            value={activeProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            disabled={projects.length === 0}
            style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff' }}
          >
            {projects.length === 0 && <option value="">{projectsLoading ? 'Loading projects...' : projectsError ? 'Could not load projects' : 'No projects available'}</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Filter size={16} color="var(--text-secondary)" />
          <label htmlFor="findings-severity" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Severity:</label>
          <select
            id="findings-severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff' }}
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
            <option value="informational">Informational</option>
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="findings-status" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Status:</label>
          <select
            id="findings-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FindingStatus | 'all')}
            style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff' }}
          >
            <option value="all">All statuses</option>
            {Object.entries(findingStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="findings-sort" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Sort by:</label>
          <select
            id="findings-sort"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as FindingSort)}
            style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff' }}
          >
            {Object.entries(findingSortLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <label htmlFor="findings-search" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Search:</label>
          <input
            id="findings-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Title, description or remediation"
            style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff', maxWidth: '100%', boxSizing: 'border-box' }}
          />
          {(searchQuery || severityFilter !== 'all' || statusFilter !== 'all') && (
            <button type="button" onClick={() => { setSearchQuery(''); setSeverityFilter('all'); setStatusFilter('all'); }}>Clear filters</button>
          )}
        </div>
      </div>

      {!projectsLoading && !projectsError && activeProjectId && !isLoading && !isError && (
        <p role="status" style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          Showing {filteredFindings.length} of {findings.length} findings
        </p>
      )}

      {projectsLoading ? (
        <div style={{ color: 'var(--text-secondary)' }}>Loading projects...</div>
      ) : projectsError ? (
        <div role="alert" className="card" style={{ color: 'var(--accent-red)' }}>
          <p>Could not load projects: {(projectsFetchError as Error)?.message ?? 'Unknown error'}</p>
          <button type="button" onClick={() => void refetchProjects()}>Retry</button>
        </div>
      ) : projects.length === 0 ? (
        <div className="card">No projects available. Create a project to view findings.</div>
      ) : isLoading ? (
        <div style={{ color: 'var(--text-secondary)' }}>Loading findings...</div>
      ) : isError ? (
        <div role="alert" className="card" style={{ color: 'var(--accent-red)' }}>
          <p>Could not load findings.</p>
          <button type="button" onClick={() => void refetch()}>Retry</button>
        </div>
      ) : filteredFindings.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
          <FileSearch aria-hidden="true" size={48} color="var(--text-secondary)" style={{ marginBottom: '1rem' }} />
          <h3>{findings.length === 0 ? 'No Stored Findings' : 'No Matching Findings'}</h3>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
            {findings.length === 0
              ? 'This project has no stored findings. This does not confirm that targets were assessed or are safe. Review scan completion and analysis coverage before drawing conclusions.'
              : 'No stored findings match the selected filters. Clear filters to view the stored findings; filtering does not change their status.'}
          </p>
        </div>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th>Risk Score</th>
                <th>Severity</th>
                <th>Confidence</th>
                <th>Finding Title</th>
                <th>Status</th>
                <th>Remediation</th>
              </tr>
            </thead>
            <tbody>
              {filteredFindings.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                      <strong style={{ fontSize: '1.1rem', color: f.risk_score >= 80 ? 'var(--accent-red)' : f.risk_score >= 60 ? 'var(--accent-orange)' : 'var(--accent-yellow)' }}>
                        {f.risk_score}
                      </strong>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>/100</span>
                    </div>
                  </td>
                  <td>
                    <span className={`badge badge-${f.severity.toLowerCase()}`}>
                      {f.severity}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{f.confidence_score}/100</span>
                  </td>
                  <td style={{ fontWeight: 600, maxWidth: '360px', overflowWrap: 'anywhere' }}>
                    {f.title}
                    <details style={{ marginTop: '0.5rem', fontWeight: 400, fontSize: '0.85rem' }}>
                      <summary aria-label={`View details for ${f.title}`} style={{ cursor: 'pointer' }}>View details</summary>
                      <p style={{ marginTop: '0.5rem', whiteSpace: 'pre-wrap' }}>
                        {f.description?.trim() ? f.description : 'No description recorded.'}
                      </p>
                      <h4 style={{ marginTop: '0.75rem' }}>Stored evidence</h4>
                      {f.evidence && Object.keys(f.evidence).length > 0 ? (
                        <pre tabIndex={0} aria-label={`Stored evidence for ${f.title}`} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '16rem', overflow: 'auto', padding: '0.5rem', background: 'var(--bg-secondary)' }}>
                          {JSON.stringify(f.evidence, null, 2)}
                        </pre>
                      ) : <p>No evidence recorded.</p>}
                      <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem' }}>Stored observations only; candidate findings still require applicability review.</p>
                    </details>
                  </td>
                  <td>
                    <span className="badge badge-low" style={{ background: 'rgba(139, 92, 246, 0.15)', color: 'var(--accent-purple)', borderColor: 'rgba(139, 92, 246, 0.3)' }}>
                      {f.status}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '280px' }}>
                    {f.remediation || 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

