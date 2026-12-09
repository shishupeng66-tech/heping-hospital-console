# 本地账号权限

客户端导航只用于显示。所有业务页面在服务端调用 `requireUser()`，业务 API 调用 `apiIdentity()`。
员工管理页面调用 `requireAdministrator()`；每次员工管理 API 还会在账号服务中读取数据库会话并验证管理员角色。
不使用客户端传来的角色、权限、工号或用户 ID 判断当前操作者。

角色 `admin` 为管理员、`user` 为普通员工；扩展角色时同步修改 Better Auth Admin 插件、角色校验、UI 与测试。
