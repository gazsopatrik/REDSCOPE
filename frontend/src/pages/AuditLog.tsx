import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { User } from 'lucide-react';
import { getAllProjects, getAuditLogs } from '../api/client';
import { Project, AuditLog } from '../types';
import { filterAuditLogs } from '../utils/auditLogs';

export const AuditLogPage: React.FC = () => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const { data: projects = [], isLoading: projectsLoading, isError: projectsError, refetch: retryProjects } = useQuery<Project[]>({
    queryKey: ['projects'],
    queryFn: getAllProjects,
  });

  const activeProjectId = selectedProjectId || (projects[0]?.id ?? '');

  const { data: auditLogs = [], isLoading, isError: auditError, refetch: retryAuditLogs } = useQuery<AuditLog[]>({
    queryKey: ['auditLogs', activeProjectId],
    queryFn: () => (activeProjectId ? getAuditLogs(activeProjectId) : Promise.resolve([])),
    enabled: !!activeProjectId,
  });

  const filteredLogs = filterAuditLogs(auditLogs, searchQuery);

  return (
    <div className="page-container">
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>Audit Log</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Recorded project events and scope checks. Showing up to 100 recent entries.</p>
      </div>

      <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <label htmlFor="audit-project" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Project:</label>
        <select
          id="audit-project"
          value={activeProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-secondary)', color: '#fff' }}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <label htmlFor="audit-search">Search loaded events:</label>
        <input
          id="audit-search"
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Actor, action, entity type or ID"
          aria-describedby="audit-search-scope"
          style={{ padding: '0.5rem', maxWidth: '100%', boxSizing: 'border-box', background: 'var(--bg-secondary)', color: '#fff', border: '1px solid var(--border-light)', borderRadius: '6px' }}
        />
        {searchQuery && <button type="button" onClick={() => setSearchQuery('')}>Clear search</button>}
      </div>
      <p id="audit-search-scope" style={{ color: 'var(--text-secondary)' }}>Search applies only to the loaded recent entries, not the full audit history.</p>
      {!projectsLoading && !projectsError && activeProjectId && !isLoading && !auditError && (
        <p role="status">Showing {filteredLogs.length} of {auditLogs.length} loaded events</p>
      )}

      {projectsLoading ? (
        <div style={{ color: 'var(--text-secondary)' }}>Loading projects...</div>
      ) : projectsError ? (
        <div role="alert" className="card" style={{ color: 'var(--accent-red)' }}>
          <p>Could not load projects.</p>
          <button type="button" onClick={() => void retryProjects()}>Retry</button>
        </div>
      ) : !activeProjectId ? (
        <div className="card">No projects available. Create a project to view its audit log.</div>
      ) : isLoading ? (
        <div style={{ color: 'var(--text-secondary)' }}>Loading audit log records...</div>
      ) : auditError ? (
        <div role="alert" className="card" style={{ color: 'var(--accent-red)' }}>
          <p>Could not load audit log records.</p>
          <button type="button" onClick={() => void retryAuditLogs()}>Retry</button>
        </div>
      ) : auditLogs.length === 0 ? (
        <div className="card">No audit log records for this project yet.</div>
      ) : filteredLogs.length === 0 ? (
        <div className="card">No loaded events match this search. Clear search to see all loaded events.</div>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th>Timestamp (local time)</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity Type</th>
                <th>Event Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                      <User size={14} color="var(--accent-blue)" />
                      <strong style={{ fontSize: '0.85rem' }}>{log.actor}</strong>
                    </div>
                  </td>
                  <td>
                    <code style={{ fontSize: '0.8rem', background: '#0b0f19', color: 'var(--accent-green)', padding: '0.25rem 0.5rem', borderRadius: '4px' }}>
                      {log.action}
                    </code>
                  </td>
                  <td>
                    <span style={{ textTransform: 'capitalize' }}>{log.entity_type}</span>
                    {log.entity_id && <div style={{ overflowWrap: 'anywhere', fontSize: '0.75rem' }}>{log.entity_id}</div>}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', maxWidth: '320px' }}>
                    {log.details && Object.keys(log.details).length > 0 ? (
                      <details>
                        <summary style={{ cursor: 'pointer' }}>View event details</summary>
                        <pre
                          tabIndex={0}
                          aria-label={`Details for ${log.action} event ${log.id}`}
                          style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', background: '#0b0f19', padding: '0.375rem', borderRadius: '4px', maxHeight: '16rem', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                        >
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      <span>No event details recorded.</span>
                    )}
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

