# 工作区检查、项目搬迁与文档来源重绑

`relocate`、`sources`、`rebind` 从插件 0.9.7 起提供。使用与插件内核匹配的工具。下面的示例从已安装依赖的源码目录运行。使用 npm 0.9.7 与 TDB 0.9.4 时，将 `node scripts/upgrade-kernel.mjs` 替换为 `npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade`。主线 tarball 使用其已校验的绝对路径作为 `--package` 的值。 [发布与校验](release-0.9.7.md) · [主线内核升级](tdb-0.9.5-upgrade.md) · [English](#english)

## 只读检查

插件的 `GET /api/dsh-trivium/status`、完整性检查和替代提案列表会借用本进程已打开的库，或短暂只读打开现有库。可以查询其他已登记工作区，活动工作区仍指向原库。状态接口中的 `open` 表示本进程持有句柄。需要先留存旧库时仍可显示可读的节点数和维度。面板随后加载记忆列表属于正常打开，可能初始化新库或同步 JSONL。

| 状态 | 处理 |
|---|---|
| `uninitialized` | 目录存在，首次正常使用可建库。 |
| `missing`、`corrupt`、`missingLock` | 对照实际路径，检查完整文件组和原协调锁文件。搬过项目时在新路径操作。 |
| `locked` | 等占用者释放后刷新。 |
| `prepareRequired`、`migrationRequired`、`newerFormat` | 按实际格式使用匹配的工具和内核。 |
| `relocationRequired`、`relocationPending` | 按下文预览或续跑搬迁。 |

多个新版进程共用设置时，写入会在锁内重读并合并。不同字段可并存，同一字段以后一次保存为准。遇到 `SETTINGS_BUSY` 可稍后重试。旧插件和直接编辑 JSON 的程序需先退出。检查更新后，按目标版本说明完成准备。Web 使用固定版本命令，Desktop 在应用内「插件」页选择对应版本，或完全退出后在实际桌面 profile 使用应用自带的 pnpm。

## 搬迁整个项目

1. 退出使用该项目的所有宿主、托盘进程和 Worker。在原位置完成进行中的升级或回退，保留完整文件组。
2. 将项目移到新位置，包括隐藏的 `.dsh`、已有的 `.dsh-trivium-upgrade` 和文档目录。下面的命令负责调整移动后的登记。旧位置如仍有独立库或交接记录，工具会停止，先核对两份项目的归属。
3. 使用与宿主相同的设置环境。选择顺序为 `DSH_TRIVIUM_SETTINGS`、`DSH_HOME/trivium.json`、`~/.dsh/trivium.json`。共享设置应位于项目库目录之外。将示例中的路径替换为真实路径，`--from` 使用原来的绝对物理路径。

```sh
node scripts/upgrade-kernel.mjs status "D:/new/project"
node scripts/upgrade-kernel.mjs relocate "D:/new/project" --from "D:/old/project"
```

核对预览中的新旧路径、设置文件、登记变动、升级记录和交接回执数量。确认时把 `MOVE_ID` 换成此次返回的 `previewId`。

```sh
node scripts/upgrade-kernel.mjs relocate "D:/new/project" --from "D:/old/project" --confirm MOVE_ID
node scripts/upgrade-kernel.mjs status "D:/new/project"
```

已有登记和 JSONL 同步哈希随路径转移。升级记录、交接分配和回执沿用原身份。只排队了交接消息、尚未建库的工作区也能搬迁。快照按原 ID 读取。记忆正文、历史出处和图中创建时的工作区名称保留原值。搬迁完成后刷新面板，重新打开旧复核操作的预览。

## 逐个重绑文档目录

原来源按导入根目录和相对文件名识别。移动整个项目或单独调整文档根目录后，在下次导入前执行以下步骤。若只有文档目录改名，直接从这里开始。

```sh
node scripts/upgrade-kernel.mjs sources "D:/new/project"
node scripts/upgrade-kernel.mjs rebind "D:/new/project" --from SOURCE_ROOT --dir "docs/manual"
node scripts/upgrade-kernel.mjs rebind "D:/new/project" --from SOURCE_ROOT --dir "docs/manual" --confirm BIND_ID
```

- 对照示例文件和文档数，用列表中的 `sourceRoot` 替换 `SOURCE_ROOT`。也可以传入大小写完全匹配的原目录绝对路径。新目录填写相对工作区的目录。
- 核对新增、更新、相同和跳过列表。预览沿用目录导入的文件数、深度和大小限制。把本目录的 `previewId` 填入 `BIND_ID`。目标已归属于另一来源时，分别保留两组来源。
- 确认只更新 `.dsh/trivium-document-roots.json`。回到文档依据面板，重新预览并确认导入，检查受影响的事实。同一相对文件继续沿用原文档 ID，修订保留旧引用。单个文件改名会产生新的相对路径。早期手填的来源 ID 保留原值。
- 旧根停用。需要撤回时，在原目录可用后，用同一个 `sourceRoot` 显式绑回。多次搬迁时随库保留映射文件。

## 中断、冲突与回退

- 预览过期时重新预览。设置中的新旧 JSONL 哈希冲突时先核对工作区和文件来源。升级备份校验失败时恢复匹配的完整留存组。
- 搬迁中断时保留 `.dsh-trivium-upgrade/relocating.json`。工具会阻止常规打开和升级。保持宿主关闭，在相同设置环境运行 `status`，按其中的原路径重新预览并确认。若进程异常退出，遗留锁可能需要约 30 秒才可回收。
- 返回原路径时先完成当前搬迁，再反向移动并按相同步骤登记和重绑。数据库版本回退仍用 `rollback`。原 `before` 按原校验值保存，工具只在恢复副本中调整交接归属，升级后新增内容随 `after` 留存。若目录绑定晚于恢复点，回退后需再次列出来源并重绑，旧版插件需使用其能识别的原路径。
- 从主线 TDB 0.9.5 回退时，先完成搬迁，再用目标包恢复从 0.9.4 留存的整组库，最后替换插件。已发布 npm 0.9.7 和 0.9.6 共用 TDB 0.9.4，这两版间降级可保留当前库。降到 0.9.6 前先完成待续写和搬迁。0.9.6 按原目录识别来源，若仍使用新目录，请暂缓再次导入。 [内核回退](tdb-0.9.5-upgrade.md#回退到-tdb-094) · [同内核插件回退](release-0.9.7.md)

## English

Use a CLI that matches the plugin's kernel. For the published npm 0.9.7 with TDB 0.9.4, replace `node scripts/upgrade-kernel.mjs` in the examples with `npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade`. For a main-based archive, supply its verified absolute path as the `--package` value. [Release and verification](release-0.9.7.en.md) · [Main kernel upgrade](tdb-0.9.5-upgrade.en.md)

Status, integrity and proposal diagnostics borrow a live handle or briefly open an existing library read-only. Loading the memory list can initialize a library or sync JSONL. Participating writers serialize settings changes and merge separate fields. The last save wins for the same field. Retry a busy settings write.

Stop all hosts and Workers. Finish any upgrade or rollback at the original location. Move the entire project including hidden `.dsh`, `.dsh-trivium-upgrade` and document directories. Use the same settings environment as the host. Run the commands above from the plugin checkout.

1. Run `status` at the new location, then `relocate` with the previous absolute physical path. Check both paths, the settings location and the inbox count. Repeat with `--confirm` and the returned preview ID. This updates registration, the JSONL sync hash, the active upgrade journal and inbox ownership. Historical graph text retains its original wording.
2. Before importing again, run `sources`. For each moved root, preview `rebind` with its original digest and the new workspace-relative directory. Check the bounded file list and confirm with that preview ID. The binding travels in `.dsh/trivium-document-roots.json`. To reverse a binding, point the same digest back to the original directory.
3. Preview and confirm the actual import in the evidence panel. Matching relative names keep their document identities and historical citations. Renaming individual files creates new paths.
4. If interrupted, keep the journal and both file groups. Run `status`, preview again and resume with the same settings location. Resolve conflicting hashes or restore matching retained files before retrying. To move back, finish the current operation first and repeat in reverse. Kernel rollback preserves the original backup and adjusts inbox ownership in the restored copy. Rebind directories again if the restored copy predates the binding.
5. To roll back from main's TDB 0.9.5, finish relocation, restore the complete retained 0.9.4 library with the target package and then replace the plugin. Published versions 0.9.7 and 0.9.6 share TDB 0.9.4, so a downgrade between those versions can keep the current library. Finish pending extraction and relocation before downgrading to 0.9.6. It identifies sources by their original directories. If the paths still differ, pause imports. [Kernel rollback](tdb-0.9.5-upgrade.en.md#roll-back-to-tdb-094) · [Downgrade on the same kernel](release-0.9.7.en.md)
