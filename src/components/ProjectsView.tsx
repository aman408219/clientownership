import React, { useEffect, useState } from 'react';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import {
  PROJECT_STATUSES,
  PROPERTY_TYPES,
  UNIT_STATUSES,
  type ProjectRecord,
  type ProjectStatus,
  type PropertyType,
  type PublicUser,
  type UnitStatus,
} from '../types';
import { EmptyState, formatCurrencyINR, Modal, StatusText } from './SharedUI';

interface ProjectsViewProps {
  user: PublicUser;
  refreshSignal: number;
}

export function ProjectsView({ user, refreshSignal }: ProjectsViewProps) {
  const isAdmin = user.role === 'admin';
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Project create/edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [pName, setPName] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pCity, setPCity] = useState('');
  const [pState, setPState] = useState('Haryana');
  const [pCountry, setPCountry] = useState('India');
  const [pType, setPType] = useState<PropertyType>('Flat');
  const [pStatus, setPStatus] = useState<ProjectStatus>('Active');
  const [pFacing, setPFacing] = useState('');
  const [pPriceRange, setPPriceRange] = useState('');
  const [pStartingPrice, setPStartingPrice] = useState('');
  const [pBuilder, setPBuilder] = useState('');
  const [pBuilderInfo, setPBuilderInfo] = useState('');
  const [pRera, setPRera] = useState('');
  const [pDescription, setPDescription] = useState('');
  const [pHighlights, setPHighlights] = useState('');
  const [pLaunch, setPLaunch] = useState('');
  const [pPossession, setPPossession] = useState('');
  const [pAmenities, setPAmenities] = useState('');
  const [pConfigs, setPConfigs] = useState('');

  // Unit form
  const [unitNumber, setUnitNumber] = useState('');
  const [unitType, setUnitType] = useState('');
  const [unitStatus, setUnitStatus] = useState<UnitStatus>('Available');
  const [unitPrice, setUnitPrice] = useState('');

  // Delete confirmation modals
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleteUnitTarget, setDeleteUnitTarget] = useState<{
    projectId: string;
    unitId: string;
    unitNumber: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      const res = await api.listProjects(search || undefined);
      setProjects(res.projects);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load projects.');
    }
  }

  useEffect(() => {
    load();
  }, [search, refreshSignal]);

  function openCreate() {
    setEditing(null);
    setPName('');
    setPLocation('');
    setPCity('');
    setPState('Haryana');
    setPCountry('India');
    setPType('Flat');
    setPStatus('Active');
    setPFacing('');
    setPPriceRange('');
    setPStartingPrice('');
    setPBuilder('Emperium Buildtech Pvt. Ltd.');
    setPBuilderInfo('');
    setPRera('');
    setPDescription('');
    setPHighlights('');
    setPLaunch('');
    setPPossession('');
    setPAmenities('');
    setPConfigs('');
    setFormOpen(true);
  }

  function openEdit(p: ProjectRecord) {
    setEditing(p);
    setPName(p.name);
    setPLocation(p.location);
    setPCity(p.city);
    setPState(p.state);
    setPCountry(p.country);
    setPType(p.propertyType);
    setPStatus(p.status);
    setPFacing(p.facing);
    setPPriceRange(p.priceRange);
    setPStartingPrice(String(p.startingPrice || ''));
    setPBuilder(p.builderName);
    setPBuilderInfo(p.builderInfo);
    setPRera(p.reraNumber);
    setPDescription(p.description);
    setPHighlights(p.highlights);
    setPLaunch(p.launchDate);
    setPPossession(p.possessionDate);
    setPAmenities(p.amenities.join(', '));
    setPConfigs(p.configurations.join(', '));
    setFormOpen(true);
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: pName.trim(),
      location: pLocation.trim(),
      city: pCity.trim(),
      state: pState.trim(),
      country: pCountry.trim(),
      propertyType: pType,
      status: pStatus,
      facing: pFacing.trim(),
      priceRange: pPriceRange.trim(),
      startingPrice: Number(pStartingPrice) || 0,
      builderName: pBuilder.trim(),
      builderInfo: pBuilderInfo.trim(),
      reraNumber: pRera.trim(),
      description: pDescription.trim(),
      highlights: pHighlights.trim(),
      launchDate: pLaunch,
      possessionDate: pPossession,
      amenities: pAmenities,
      configurations: pConfigs,
    };
    try {
      if (editing) {
        await api.updateProject(editing.id, payload);
        toast.success(`Updated project "${payload.name}".`);
      } else {
        await api.createProject(payload);
        toast.success(`Created project "${payload.name}".`);
      }
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save project.');
    }
  }

  async function confirmDeleteProject() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteTarget.id);
      if (selectedId === deleteTarget.id) setSelectedId(null);
      toast.success(`Deleted project "${deleteTarget.name}".`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to delete project.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    try {
      const res = await api.addProjectUnit(selectedId, {
        unitNumber: unitNumber.trim(),
        type: unitType.trim(),
        status: unitStatus,
        price: Number(unitPrice) || 0,
      });
      setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
      toast.success(`Added unit ${unitNumber.trim()} to ${res.project.name}.`);
      setUnitNumber('');
      setUnitType('');
      setUnitPrice('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to add unit.');
    }
  }

  async function confirmDeleteUnit() {
    if (!deleteUnitTarget) return;
    setDeleting(true);
    try {
      const res = await api.deleteProjectUnit(deleteUnitTarget.projectId, deleteUnitTarget.unitId);
      setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
      toast.success(`Unit removed from ${res.project.name}.`);
      setDeleteUnitTarget(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to remove unit.');
    } finally {
      setDeleting(false);
    }
  }

  const selected = projects.find((p) => p.id === selectedId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            Property Projects & Units
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Real-estate catalogue with linked, booked, and sold client summaries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
          />
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {projects.length === 0 ? (
        <EmptyState
          title="No property projects yet"
          description="Create a real-estate project to associate clients and manage available units."
          actionLabel={isAdmin ? 'Create First Project' : undefined}
          onAction={isAdmin ? openCreate : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {projects.map((p) => (
            <div
              key={p.id}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-neutral-900/35 hover:shadow-md"
            >
              <div className="relative overflow-hidden border-b border-neutral-800 bg-black px-6 py-5 text-white">
                <svg
                  className="pointer-events-none absolute -right-6 -bottom-6 h-32 w-32 text-white/[0.08] transition-transform duration-300 group-hover:scale-110"
                  viewBox="0 0 100 100"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="10" y="30" width="25" height="70" stroke="currentColor" strokeWidth="2" />
                  <rect x="42" y="10" width="30" height="90" stroke="currentColor" strokeWidth="2" />
                  <rect x="78" y="45" width="18" height="55" stroke="currentColor" strokeWidth="2" />
                </svg>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-white/90">
                      {p.propertyType} · {p.city}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-white">
                      {p.name}
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-white">{p.status}</span>
                </div>
                <p className="mt-3 font-mono text-xs text-white">
                  {p.priceRange || formatCurrencyINR(p.startingPrice)}
                </p>
              </div>

              <div className="flex flex-1 flex-col justify-between p-6">
                <div className="space-y-3 text-sm">
                  <p className="text-xs text-slate-500">
                    {p.location} {p.reraNumber ? `· RERA: ${p.reraNumber}` : ''}
                  </p>
                  <p className="text-slate-700 leading-relaxed">{p.description || '—'}</p>

                  <div className="grid grid-cols-4 gap-3 border-t border-slate-100 pt-4 text-xs">
                    <div>
                      <p className="text-slate-500">Linked</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {p.linkedClientsCount || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Booked</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {p.bookedClientsCount || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Sold</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#15803D]">
                        {p.soldClientsCount || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Units</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {p.units.length}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:underline"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    View Details & Units
                  </button>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs text-[#B91C1C] hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Units & Project Detail Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected?.name || 'Project'}
        subtitle={
          selected
            ? `${selected.location}, ${selected.city}, ${selected.state} · ${selected.builderName}`
            : undefined
        }
        onClose={() => setSelectedId(null)}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="mt-0.5"><StatusText value={selected.status} /></dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Facing</dt>
                <dd className="mt-0.5 text-slate-800">{selected.facing || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Launch / Possession</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-800">
                  {selected.launchDate || '—'} / {selected.possessionDate || '—'}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-slate-500">Amenities & Configurations</dt>
                <dd className="mt-1 text-xs text-slate-700">
                  {[...selected.configurations, ...selected.amenities].join(' · ') || '—'}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-200 pt-5">
              <h4 className="text-sm font-semibold text-slate-900">
                Inventory Units ({selected.units.length})
              </h4>
              {isAdmin && (
                <form
                  onSubmit={handleAddUnit}
                  className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5"
                >
                  <input
                    type="text"
                    required
                    value={unitNumber}
                    onChange={(e) => setUnitNumber(e.target.value)}
                    placeholder="Unit #"
                    className="rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value)}
                    placeholder="Type (e.g. 3 BHK)"
                    className="rounded-md border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={unitStatus}
                    onChange={(e) => setUnitStatus(e.target.value as UnitStatus)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    {UNIT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="Price (INR)"
                    className="rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[#0F766E] px-3 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                  >
                    Add Unit
                  </button>
                </form>
              )}

              <div className="mt-4 max-h-[300px] overflow-auto overscroll-x-contain rounded-md border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                    <tr>
                      <th className="px-4 py-2.5">Unit #</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Price</th>
                      {isAdmin && <th className="px-4 py-2.5 text-right">Remove</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selected.units.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 5 : 4}
                          className="px-4 py-6 text-center text-slate-500"
                        >
                          No units added yet.
                        </td>
                      </tr>
                    ) : (
                      selected.units.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                            {u.unitNumber}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{u.type}</td>
                          <td className="px-4 py-2.5">
                            <StatusText value={u.status} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {formatCurrencyINR(u.price)}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteUnitTarget({
                                    projectId: selected.id,
                                    unitId: u.id,
                                    unitNumber: u.unitNumber,
                                  })
                                }
                                className="text-[#B91C1C] hover:underline"
                              >
                                Remove
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Project Modal */}
      <Modal
        open={formOpen}
        title={editing ? 'Edit Project' : 'Create New Project'}
        onClose={() => setFormOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveProject} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Project Name *</label>
              <input type="text" required value={pName} onChange={(e) => setPName(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">City *</label>
              <input type="text" required value={pCity} onChange={(e) => setPCity(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Location / Sector</label>
              <input type="text" value={pLocation} onChange={(e) => setPLocation(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Property Type</label>
              <select value={pType} onChange={(e) => setPType(e.target.value as PropertyType)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Project Status</label>
              <select value={pStatus} onChange={(e) => setPStatus(e.target.value as ProjectStatus)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Price Range</label>
              <input type="text" value={pPriceRange} onChange={(e) => setPPriceRange(e.target.value)} placeholder="₹1.8 Cr – ₹3.2 Cr" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Starting Price (INR)</label>
              <input type="number" min={0} value={pStartingPrice} onChange={(e) => setPStartingPrice(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Builder Name</label>
              <input type="text" value={pBuilder} onChange={(e) => setPBuilder(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">RERA Number</label>
              <input type="text" value={pRera} onChange={(e) => setPRera(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Launch Date</label>
              <input type="date" value={pLaunch} onChange={(e) => setPLaunch(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Possession Date</label>
              <input type="date" value={pPossession} onChange={(e) => setPPossession(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Facing Direction</label>
              <input type="text" value={pFacing} onChange={(e) => setPFacing(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Description</label>
              <textarea rows={2} value={pDescription} onChange={(e) => setPDescription(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Amenities (comma-separated)</label>
              <input type="text" value={pAmenities} onChange={(e) => setPAmenities(e.target.value)} placeholder="Clubhouse, Pool, EV Charging" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Configurations (comma-separated)</label>
              <input type="text" value={pConfigs} onChange={(e) => setPConfigs(e.target.value)} placeholder="3 BHK, 4 BHK Penthouse" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
            <button type="submit" className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]">
              {editing ? 'Save Project' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Project Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Confirm Delete"
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          <p className="text-sm text-slate-700">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-slate-900">{deleteTarget?.name}</span>? This will
            permanently remove the project and its inventory units.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDeleteProject}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white hover:bg-[#991B1B] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Unit Confirmation Modal */}
      <Modal
        open={Boolean(deleteUnitTarget)}
        title="Confirm Delete"
        onClose={() => {
          if (!deleting) setDeleteUnitTarget(null);
        }}
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          <p className="text-sm text-slate-700">
            Are you sure you want to delete unit{' '}
            <span className="font-mono font-semibold text-slate-900">
              {deleteUnitTarget?.unitNumber}
            </span>
            ?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteUnitTarget(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDeleteUnit}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white hover:bg-[#991B1B] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
