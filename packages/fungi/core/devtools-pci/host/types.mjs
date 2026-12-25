// =============================================================================
// @galerina/devtools-pci — PCI DSS 4.0.1 Compliance Types
//
// Type definitions for PCI audit findings and reports.
// Schema version: fungi.pci-audit.v1
// =============================================================================
/** Families a source-level static checker cannot attest (require infra/process evidence). */
export const PCI_UNMODELLED_FAMILIES = [
    "1", "2", "5", "9", "11",
];
/** All PCI requirement codes that this checker covers (models + can attest). */
export const ALL_PCI_REQUIREMENTS = [
    "3.3", "3.5", "4.2", "6.2", "6.3", "7", "8", "10.2", "10.3", "12.6",
];
