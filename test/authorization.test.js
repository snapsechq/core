import { describe, it, expect } from "vitest";
import authorization, {
    AuthorizationEngine,
    Roles,
    hasRoleAccess,
    hasPermission,
    hasAllPermissions,
    ForbiddenError,
    UnauthorizedError,
    PolicyRegistry,
} from "../src/authorization/index.js";

describe("@snapsec/authorization", () => {
    describe("Roles & Hierarchy", () => {
        it("correctly evaluates role hierarchy", () => {
            expect(hasRoleAccess("Platform Admin", "Admin")).toBe(true);
            expect(hasRoleAccess("Admin", "Manager")).toBe(true);
            expect(hasRoleAccess("Developer", "Admin")).toBe(false);
            expect(hasRoleAccess("Auditor", "Developer")).toBe(false);
            expect(hasRoleAccess("InvalidRole", "Admin")).toBe(false);
        });
    });

    describe("Permissions & Wildcards", () => {
        it("evaluates exact and wildcard permissions", () => {
            const platformAdmin = { roles: ["Platform Admin"] };
            const adminUser = { roles: ["Admin"] };
            const devUser = { roles: ["Developer"] };
            const auditorUser = { roles: ["Auditor"] };

            expect(hasPermission(platformAdmin, "anything:read")).toBe(true);
            expect(hasPermission(adminUser, "assessment:create")).toBe(true);
            expect(hasPermission(adminUser, "org:manage_members")).toBe(true);
            expect(hasPermission(adminUser, "org:update")).toBe(true);
            expect(hasPermission(adminUser, "member:delete")).toBe(true);
            expect(hasPermission(devUser, "org:manage_members")).toBe(false);
            expect(hasPermission(devUser, "member:delete")).toBe(false);
            expect(hasPermission(devUser, "assessment:create")).toBe(false);
            expect(hasPermission(devUser, "assessment:read")).toBe(true);
            expect(hasPermission(auditorUser, "assessment:delete")).toBe(false);
        });

        it("evaluates hasAllPermissions", () => {
            const adminUser = { roles: ["Admin"] };
            expect(hasAllPermissions(adminUser, ["assessment:read", "assessment:create"])).toBe(true);

            const devUser = { roles: ["Developer"] };
            expect(hasAllPermissions(devUser, ["assessment:read", "assessment:create"])).toBe(false);
        });
    });

    describe("Resource-Level Policies & Fluent Engine", () => {
        const org1 = "org_123";
        const org2 = "org_999";

        const assessmentResource = {
            type: "assessment",
            id: "asm_1",
            orgId: org1,
            ownerId: "user_owner",
            collaborators: ["user_collab_1", "user_collab_2"],
        };

        it("allows Platform Admin unconditionally", async () => {
            const platformAdmin = { id: "user_platform_admin", role: "Platform Admin" };

            const canRead = await authorization
                .resource(assessmentResource)
                .for(platformAdmin)
                .can("read");

            expect(canRead).toBe(true);

            const canDelete = await authorization
                .resource(assessmentResource)
                .for(platformAdmin)
                .can("delete");

            expect(canDelete).toBe(true);
        });

        it("allows Admin within the same organization", async () => {
            const adminUser = { id: "user_admin", orgId: org1, role: "Admin" };

            const canRead = await authorization
                .resource(assessmentResource)
                .for(adminUser)
                .can("read");

            expect(canRead).toBe(true);
        });

        it("denies Admin from a different organization (cross-tenant isolation)", async () => {
            const crossOrgAdmin = { id: "user_admin_2", orgId: org2, role: "Admin" };

            const canRead = await authorization
                .resource(assessmentResource)
                .for(crossOrgAdmin)
                .can("read");

            expect(canRead).toBe(false);
        });

        it("allows a Member/Developer only if they are an explicit collaborator", async () => {
            const collaborator = { id: "user_collab_1", orgId: org1, role: "Developer" };
            const nonCollaborator = { id: "user_stranger", orgId: org1, role: "Developer" };

            const collabAccess = await authorization
                .resource(assessmentResource)
                .for(collaborator)
                .can("read");

            expect(collabAccess).toBe(true);

            const nonCollabAccess = await authorization
                .resource(assessmentResource)
                .for(nonCollaborator)
                .can("read");

            expect(nonCollabAccess).toBe(false);
        });

        it("require() throws ForbiddenError when access is denied", async () => {
            const nonCollaborator = { id: "user_stranger", orgId: org1, role: "Developer" };

            await expect(
                authorization
                    .resource(assessmentResource)
                    .for(nonCollaborator)
                    .require("update")
            ).rejects.toThrow(ForbiddenError);
        });

        it("require() passes without throwing when access is granted", async () => {
            const collaborator = { id: "user_collab_1", orgId: org1, role: "Developer" };

            const result = await authorization
                .resource(assessmentResource)
                .for(collaborator)
                .require("read");

            expect(result.granted).toBe(true);
        });

        it("require() throws UnauthorizedError when user is missing", async () => {
            await expect(
                authorization
                    .resource(assessmentResource)
                    .for(null)
                    .require("read")
            ).rejects.toThrow(UnauthorizedError);
        });
    });

    describe("Vulnerability Policy Checks", () => {
        const vuln = {
            type: "vulnerability",
            id: "v_101",
            orgId: "org_1",
            assigneeId: "dev_assigned",
        };

        it("allows developer if assigned, denies unassigned developer updates", async () => {
            const assignedDev = { id: "dev_assigned", orgId: "org_1", role: "Developer" };
            const otherDev = { id: "dev_other", orgId: "org_1", role: "Developer" };

            expect(await authorization.resource(vuln).for(assignedDev).can("update")).toBe(true);
            expect(await authorization.resource(vuln).for(otherDev).can("update")).toBe(false);
        });

        it("denies Auditor from updating vulnerability", async () => {
            const auditor = { id: "aud_1", orgId: "org_1", role: "Auditor" };
            expect(await authorization.resource(vuln).for(auditor).can("read")).toBe(true);
            expect(await authorization.resource(vuln).for(auditor).can("update")).toBe(false);
        });
    });

    describe("ApiKey Policy Checks", () => {
        const org1 = "org_123";
        const org2 = "org_999";

        const apiKeyOwnedByDev = {
            type: "api_key",
            id: "key_1",
            orgId: org1,
            createdBy: "user_dev_1",
        };

        const apiKeyOwnedByManager = {
            type: "api_key",
            id: "key_2",
            orgId: org1,
            createdBy: "user_mgr_1",
        };

        it("allows Admin to delete any API key in their organization", async () => {
            const adminUser = { id: "user_admin", orgId: org1, role: "Admin" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(adminUser)
                .can("delete");
            expect(canDelete).toBe(true);
        });

        it("allows Developer to delete their own API key", async () => {
            const ownerDev = { _id: "user_dev_1", orgId: org1, role: "Developer" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(ownerDev)
                .can("delete");
            expect(canDelete).toBe(true);
        });

        it("denies Developer from deleting another user's API key", async () => {
            const otherDev = { _id: "user_dev_2", orgId: org1, role: "Developer" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(otherDev)
                .can("delete");
            expect(canDelete).toBe(false);
        });

        it("allows Manager to delete their own API key", async () => {
            const ownerMgr = { _id: "user_mgr_1", orgId: org1, role: "Manager" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByManager, "api_key")
                .for(ownerMgr)
                .can("delete");
            expect(canDelete).toBe(true);
        });

        it("denies Manager from deleting another user's API key", async () => {
            const otherMgr = { _id: "user_mgr_2", orgId: org1, role: "Manager" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByManager, "api_key")
                .for(otherMgr)
                .can("delete");
            expect(canDelete).toBe(false);
        });

        it("denies cross-organization deletion even for Admin", async () => {
            const crossOrgAdmin = { id: "user_admin_2", orgId: org2, role: "Admin" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(crossOrgAdmin)
                .can("delete");
            expect(canDelete).toBe(false);
        });

        it("denies Auditor from deleting API key due to lack of RBAC permission", async () => {
            const auditor = { id: "user_aud", orgId: org1, role: "Auditor" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(auditor)
                .can("delete");
            expect(canDelete).toBe(false);
        });

        it("allows Platform Admin to delete any API key unconditionally", async () => {
            const platformAdmin = { id: "user_platform_admin", role: "Platform Admin" };
            const canDelete = await authorization
                .resource(apiKeyOwnedByDev, "api_key")
                .for(platformAdmin)
                .can("delete");
            expect(canDelete).toBe(true);
        });
    });

    describe("Custom Policy Registration", () => {
        it("allows registering custom resource policies dynamically", async () => {
            const registry = new PolicyRegistry();
            registry.register("custom_report", {
                read: async ({ user }) => user.role === "Admin",
            });

            const engine = new AuthorizationEngine({
                policyRegistry: registry,
                rolePermissions: {
                    Admin: ["custom_report:read"],
                    Developer: ["custom_report:read"],
                },
            });

            expect(await engine.can({ role: "Admin" }, "read", { type: "custom_report" })).toBe(true);
            expect(await engine.can({ role: "Developer" }, "read", { type: "custom_report" })).toBe(false);
        });
    });
});

