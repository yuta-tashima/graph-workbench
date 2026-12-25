# Graph Workbench — 詳細リファレンス (RC4)

AIが設計グラフを生成し、人間が閲覧・検討するためのローカルソフトウェア。独自処理系、グラフの手動作図、クラウドや内蔵LLMによる推論は必要としません。

## RC4: AI実装案の段階的な検証

- 実際のローカルモデルによる変更案を隔離された架空の受注システムで検証し、コード候補を採用前にレビューする二段階パイロットを追加した。[ローカルAI実装の検証](LOCAL-AI-CYCLE.md)。
- MCP起動時の `--tools` オプションで、必要な操作だけを列挙・実行可能にできる。既定の機能と読み取り専用設定は変えない。[AIクライアント接続](AI-CLIENT-QUICKSTART.md)。
- 人間がグラフを確認 → AIが変更案を作る → 承認後にグラフへ反映 → 指示を保持してコードを変更 → ソース対応と静的判定・実行試験を更新、という一連の流れを架空の受注システムで検証する。
- `npm run verify:cycle` は実際のMCP stdioプロセスを使った試験。変更内容とユーザー承認は試験で明示的に模擬し、実案件・外部AIは使用しない。
- CKO連携は [ローカル引用参照アダプター](CKO-INTEGRATION.md) と [承認前計画・実行結果の閲覧用投影](CKO-PLAN.md) を用意。公開物に私的な会話は含めない。
- `public/CKO-Plan-Sample.html` はCKOの実ハーネスで模擬実行したサンプルを既存ビューアーで表示する。実際の計画承認・実行はCKO側に留める。
- 公開条件の詳細はリポジトリのルートとリリースノートを確認してください。[リリース準備](RELEASE.md)・[セキュリティ](../SECURITY.md)。

## すぐ見る

`public/GraphWorkbench.html` をブラウザで開くと架空の受注システムのサンプルが表示されます。
- 内部がある頂点をクリックすると下の階層へ移動。階層リンクや戻るボタンで全体へ戻る。
- 末端の頂点や辺をクリックすると必要なときだけ詳細が開く。ソースリンクが1件ならコードを自動表示。
- 拡大・縮小・全体表示。設計とコード観測の切替。変更前・変更後・差分を同じ配置で比較。
- AIはMCP／REST API／CLI／JSONで作図・更新・検証。画面側に作図・タスク生成・分析操作は置かない。

この単体版はサンプル閲覧専用。実プロジェクトは下記のローカルサーバーで閲覧します。従来の解析・MCP・API・CLIは維持しています。

### このプロジェクト自身の設計を見る

現行実装をAIが整理した階層グラフも同梱しています。ソフトウェア本体のディレクトリを対象に、読み取り専用サーバーで閲覧できます。

```powershell
node src/server.mjs --root . --file examples/self-design.graph.json
```

52頂点・71関係・35ソースリンク。あくまで実装構造の要約であり、動作保証ではありません。コード観測は別途解析が必要です。

## ローカルサーバーを起動する（Windows / Node.js 22+）

ZIPを解凍してフォルダーへ移動します。

```powershell
npm ci --ignore-scripts
npm test
npm start
```

または `start-demo.cmd` を実行してください。表示される `http://127.0.0.1:8787` をブラウザで開き、コンソールに表示された Read token を入力します。起動時の既定デモは読み取り専用。終了は Ctrl+C。Node.jsとGitは既存環境から利用し、設計閲覧・差分・既存CLIは追加のnpm依存なしで利用できます。コード抽出のためにはBabelの任意依存パッケージをインストールします。Graphvizの `dot` がPATHにあれば配置に使い、なければ内蔵簡易配置になります。

## 自分のプロジェクトで使う

グラフはGitの作業ツリー内の単一JSONを正本とする。例（Windows、既存Gitリポジトリを想定）:

```powershell
$project = "C:\path\to\your-project"
New-Item -ItemType Directory -Path (Join-Path $project "graphs") -Force
node src/cli.mjs init --root $project --file graphs/design.graph.json --id my-graph --title "設計グラフ"
node src/server.mjs --root $project --file graphs/design.graph.json
```

initは既存ファイルを上書きしません。AIはCLIまたはファイル操作でJSONを作り、必要に応じて明示的に更新します。JSON記法は `schema/graph.schema.json` と `examples/demo-project/graphs/design.graph.json` を参照してください。作業ツリーを監視するビューアーは約2.5秒ごとに再取得します。構造エラー・不正JSONの場合は最後に正常だった表示を保持します。ブラウザは閲覧用で頂点や辺を直接編集する操作はありません。

### CLI

```powershell
node src/cli.mjs get --root $project --json
node src/cli.mjs scope n-order --root $project --json
node src/cli.mjs node n-create --root $project --json
node src/cli.mjs neighbors n-create --direction out --depth 2 --kind call --root $project --json
node src/cli.mjs links n-create --root $project --json
node src/cli.mjs source l-create --root $project --json
node src/cli.mjs validate --root $project --json
node src/cli.mjs diff --from HEAD --to worktree --root $project --json
node src/cli.mjs patch proposal.json --dry-run --root $project --json
node src/cli.mjs patch proposal.json --apply --root $project --json
```

IDは例です。実際は get でグラフから取得してください。CLIのJSONは常に機械可読。更新案は現在の `baseSha256` を必須とし、IDに基づいた add/replace/remove のバッチ操作を指定します。変更案は先に dry-run を実施し、必要ならレビューしてから apply。同期されていない版を更新すると競合エラーになります。既存のGitブランチ・レビューを使い、自動コミットやpushは行いません。

### REST API

読み取り専用を既定にした起動:

```powershell
node src/server.mjs --root $project --file graphs/design.graph.json
```
人間が明示的に書込みを許可する場合だけ:
```powershell
node src/server.mjs --root $project --file graphs/design.graph.json --write
```
Read tokenで取得・検証・変更案作成、Write tokenで反映が可能。トークンは非公開にしてください。起動時に環境変数 GW_READ_TOKEN / GW_WRITE_TOKEN を設定可能（別々の十分にランダムな値）。PowerShellの例:

```powershell
$h = @{ Authorization = "Bearer $env:GW_READ_TOKEN" }
Invoke-RestMethod "http://127.0.0.1:8787/v1/graph" -Headers $h
```

|方法|パス|
|---|---|
|GET|/v1/graph?ref=worktree|
|GET|/v1/scopes （全体） or /v1/scopes/:id|
|GET|/v1/nodes/:id または /v1/edges/:id|
|GET|/v1/nodes/:id/neighbors?direction=out&depth=2&kind=call|
|GET|/v1/nodes/:id/links または /v1/edges/:id/links|
|GET|/v1/links/:id/content|
|GET|/v1/validation|
|GET|/v1/diff?from=HEAD&to=worktree|
|POST|/v1/patch/preview|
|POST|/v1/patch/apply|
|POST|/v1/layout（表示用、正本は変更しない）|

JSONの応答は `{ok:true,result:...}` または `{ok:false,error:{code,message,diagnostics}}`。RESTのpatch bodyは `schema/patch.schema.json` に従います。旧版Git比較には登録rootが実際のGitリポジトリルート、比較refとファイルが存在することが必要です。歴史コミット内のソースはgit blobとして読み取り、作業ツリーと区別します。

### ローカルMCP (stdio) — 実験実装

普段使うAIクライアントに、以下のようなローカルMCPサーバーを登録する構成です。実際のクライアントの設定形式は異なるので、既存設定の上書きはしないでください。読み取り専用が既定です。ユーザー自身が書込みを許可する場合だけ args に --write を追加します。サーバーの起動引数に指定されたプロジェクトを超えたパスは扱いません。

```json
{
  "mcpServers": {
    "graph-workbench": {
      "command": "node",
      "args": [
        "C:/path/to/graph-workbench/src/mcp.mjs",
        "--root", "C:/path/to/your-project",
        "--file", "graphs/design.graph.json"
      ]
    }
  }
}
```

stdioで graph_get, graph_node, graph_scope, graph_neighbors, graph_validate, graph_diff, graph_links, graph_source, graph_patch_preview を公開。--write 指定時 graph_patch_apply を追加します。公式仕様の 2025-11-25 の初期化ハンドシェイク、および 2026-07-28 の discovery / per-request metadata に合わせた最小ツールサーバー。両方式のプロトコル試験を行いましたが、独立MCP SDKクライアントとWindows上のローカルAIで限定的に接続を検証済みです。通常Codexとの一連の連携は未検証です。全MCP機能を実装したものではありません。

参照資料:
- https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
- https://modelcontextprotocol.io/specification/2025-11-25/server/tools
- https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
- https://modelcontextprotocol.io/specification/2026-07-28/server/discover

クラウドChatGPT等への直接接続や外部公開は未実装。ローカル実行できるAIならCLI・RESTも利用できます。

## P1実装の範囲・制限

- Graph data schema 0.1。包含階層と方向付き辺を独立させ、階層をまたぐ関係を投影。多重辺・自己ループ・孤立を許容。関係種別の絞込、上流下流検索、階層移動、頂点と辺の詳細、ファイル/シンボル逆引き、Git差分の可視化。
- コードとテストへの対応はAIが登録する。ファイルのSHA-256が変われば古い行位置を強調しない。UTF-8テキストのみ・512 KiB上限。対応はコードの正しさを証明しない。
- P2でJS/TSの静的解析、P3で実装指示と影響分析、P4でJava解析とWindows実機検証を追加済み。実行トレース・一般的な意味的整合性評価・WASMUP自動実行連携は未実装。
- JSON Schemaは同梱スキーマに使用するキーワードのみ評価する独自の限定検証器。汎用JSON Schemaエンジンではない。
- ローカルbind、Host/Originチェック、読取/書込のトークン区別、MCP書込み明示許可、登録グラフ限定、パスの閉じ込め、既知の秘密情報用パスの拒否を実装。登録された一般のソースファイルに秘密値が含まれない保証はない。公開環境・複数人運用・ネットワーク共有には使わない。
- ファイル更新は協調ロック、SHA256照合、同ディレクトリ内一時ファイルの置換。直接編集との完全排他ではない。プロセス強制終了で .gw-lock が残った場合は、更新プロセスが存在しないことを確認してから人間が判断する。
- Git差分は同じgraphId/roleのみ。IDと属性に基づく変更判定。比較時の表示に共通配置を使うが、Graphvizの自動配置は変更前の座標を完全に固定しない。面積・スケール・辺ラベルの交差回避は実機で改善が必要。GUIの表示上限150頂点/350辺（超過分は明示、探索で絞込）。
- P4ではWindows実機のEdge（ヘッドレス、デスクトップ/モバイル相当）と独立MCP SDKで操作確認済み。RC3/RC4でローカルAIによるツール呼出しと隔離試験を追加検証済み。検証結果は docs/RELEASE.md を参照。
- P0のファイルや実際のユーザーPCは変更していません。

`docs/D1-D5.md` は今回の設計案の原文です。REST /v1/scopes は全体用の専用パスを追加して、頂点ID root との衝突を避けました。initはCLIのみ。実行オプションの詳細は本READMEを優先してください。

## P2: コード観測と設計の比較

解析対象は、JavaScript / TypeScriptの指定した相対パス（既定 `src`）です。ソースコードは実行しません。
`npm install` で `@babel/parser` と `@babel/traverse` を導入してください。取得できない場合も既存の設計閲覧は使えますが、新しい解析はできません。
サンプルの単体HTMLや同梱済み観測ファイルの閲覧にはインストール不要です。

### CLI で観測を作る

PowerShell（`$project` は実際のプロジェクトルート）:

```powershell
$p = (node src/cli.mjs analyze --root $project --paths src | ConvertFrom-Json).result
$p.report | ConvertTo-Json -Depth 15
# AIの解析結果を人間が確認した後に反映する
$old = if ($null -eq $p.observedBaseSha256) { "null" } else { $p.observedBaseSha256 }
node src/cli.mjs analyze --root $project --paths src --apply --expect-design $p.designBaseSha256 --expect-observed $old --expect-preview $p.proposedSha256
node src/cli.mjs observed --root $project
node src/cli.mjs implementation --root $project
```

`analyze` は既定で読み取りのみ。保存先は設計ファイルと同じディレクトリの `observed.graph.json`。
同一ディレクトリに複数設計を置く運用はP2では非対応です（既存の別設計の観測を上書きしません）。
プレビュー時の設計ハッシュ・既存観測ハッシュ・提案ハッシュを全て照合します。コード変更後は再プレビューしてください。
設計ファイル、ソース、テスト、Git履歴を編集しません。

| 操作 | REST | MCP |
|---|---|---|
| 観測プレビュー | POST /v1/analysis/preview | graph_analyze_preview |
| 観測保存 | POST /v1/analysis/apply | graph_analyze_apply |
| 観測取得 | GET /v1/observed | graph_observed |
| 比較 | GET /v1/implementation/compare | graph_implementation_compare |
| 観測のソース | GET /v1/observed/links/:id/content | graph_observed_source |

previewは `{"paths":["src"]}`（省略時src）。applyには同じpathsと `expectedDesign`、`expectedObserved`（初回はnull）、`expectedPreview` を渡す。書込み可能設定と、RESTではWrite tokenが必要。
UIは引き続き閲覧専用です。観測グラフを再生成すると、表示中の観測は定期取得で更新されます。「コード観測」へ切り替えて確認できます。
設計頂点への対応はソースの相対パス・シンボル・SHA-256・登録済み行範囲が一致した場合のみ。設計側がリンクをまだ持たない場合はAIが明示的に追加する必要があります。ファイル全体のハッシュで照合するため、無関係な行の修正でも再確認が必要です。

- `observed`: 静的な直接呼出し候補が検出された（処理の順序・回数・条件、実行時の到達・動作は未証明）。
- `not-observed`: 対応先はあるが直接呼出し候補は未検出。不在の保証ではない。
- `unconfirmed` / `stale` / `unlinked`: 対応未確定、ハッシュ相違、または未接続。
- `not-checked`: データ、イベント、状態遷移、順序など自動判定対象外。
- `additional-observed`: 対応済み頂点間で、設計にはない直接呼出し候補。違反と断定しない。
- `potential-violation`: 禁止関係の静的候補。人間のレビューが必要。

P2は関数宣言・関数式・アロー関数・一部のメソッド定義、字句束縛に基づく呼出し、単純な相対ESM import / CommonJS require に対応します。
動的関数、クラスの動的ディスパッチ、DIコンテナ、外部ライブラリ、別言語、再エクスポートや型推論、JSXの実行は未対応。未解決先を明記し、解析失敗ファイルも記録します。
200ファイル、1ファイル512KiB、全体8MiB、探索5000項目、グラフ4MiBの制限を設けています。
`GW_BABEL_BUNDLE` は開発環境で明示指定する信頼済みのBabelテストアダプターです。通常利用では設定不要。配布物に外部バンドルは同梱していません。

## P3: 設計を基準に実装を依頼する

### 推奨する使い方

1. 普段のAIから設計を取得・変更案を作る。頂点と接続・制約を人間がグラフで確認する。
2. 変更案を `impact-patch` で確認し、必要に応じて承認して既存の patch apply を行う（独自の承認DBやGit管理機構は追加しない）。
3. 現在の設計から対象頂点を指定して実装指示JSONを作る。実装前のJSONを保持し、AIに渡す。
4. AIはソースの実装、テスト、必要な対応リンクの更新を行う。設計の意味を変更する必要があれば、新たな設計変更案を提示する。
5. 元の指示JSONに対して `check-task` を実行する。グラフの構造、ソース参照、静的直接呼出しを再確認する。テスト結果や未解決項目は人間が別途確認する。

```powershell
# Windows PowerShellでもUTF-8のJSONとして保存できるよう、.NETのWriteAllTextを使用
$t = node src/cli.mjs task --root $project --nodes n-create --goal "注文受付の修正" --paths src
[IO.File]::WriteAllText((Join-Path $PWD "task.json"), ($t -join [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
node src/cli.mjs check-task task.json --root $project
node src/cli.mjs impact --root $project --nodes n-check --depth 3
node src/cli.mjs impact-patch proposal.json --root $project
node src/cli.mjs impact-git --root $project --from HEAD --to worktree --depth 3
```

CLIは `ok/result` で包んだJSONを返す。check-taskはそのまま保存した出力または内側のtask JSONを受け付ける。
実装前の指示JSONはユーザーが管理する。自身の整合性ハッシュは電子署名・認証ではない。信頼できる元の指示を保存し、AIによる再生成で置き換えない。
設計の構造・意味が変更された場合は指示を作り直す。全設計を保守的に照合するため、対象外の設計変更でも再確認が必要。
既存の source/test 参照についてSHA-256、シンボルがあるときの行範囲だけの更新は許容する。ただし参照が本当に正しいか静的解析で再確認する。
候補ファイルは編集権限の許可リストではない。意図的に新規ファイルを作る場合はAIが説明する。

### 判定

- `blocked`: 設計の意味が変更された、必要なソース参照が未確認、直接呼出し候補が確認できない、禁止関係の候補、など。静的な未検出は不存在の証明ではない。
- `review-required`: 機械判定上のブロッカーなし。ただしテスト・条件・順序・未解決呼出し等のレビューが残る。最終合格とはしない。
- `check-task` はコードを実行せずに新しい静的解析プレビューを生成し、観測ファイル自体は書き換えない。新規解析不可の場合、同梱/保存済み観測は参考情報のみ。必要な呼出しの検証はブロックする。
- CLIの終了コード5はブロッカーあり。0はコマンド成功であり、製品品質の合格を意味しない。

### 影響範囲

直接（橙）、呼出し元・依存元（紫）、関係の下流（緑）、階層上の文脈（灰）を区別。変更前後を両方探索し、削除された辺と頂点にも対応する。
Gitではコミット間またはコミット→作業ツリーを比較する。作業ツリーにはステージ済・未ステージ・無視されていない未追跡ファイルを含む。変更パスに対応する登録リンクを起点とし、未対応パスを明示する。秘匿用パスの一部は除外する。Git差分はタスク専用差分ではない。
探索は既定3段、最大10段、選択範囲200頂点、各版500影響頂点、表示辺2000件を上限とする。ビューアはさらに既存の表示上限がある。省略表示を確認し、必要なら範囲を分ける。ファイル変更は行単位でなくファイル単位のため、関連頂点を広めに拾う。

| 操作 | REST | MCP |
|---|---|---|
| 実装指示作成 | POST /v1/tasks/create | graph_task_create |
| 実装確認 | POST /v1/tasks/check | graph_task_check |
| 選択頂点/ファイルの影響 | POST /v1/impact | graph_impact |
| Git差分の影響 | GET /v1/impact/git?from=HEAD&to=worktree | graph_impact_git |
| 設計パッチの影響 | POST /v1/impact/patch | graph_impact_patch |

作成リクエストは `{"nodeIds":["n-create"],"goal":"注文受付の修正","paths":["src"]}`。実装確認はRESTではtask JSONそのもの、MCPでは `{"task": <task JSON>}`。
影響リクエストは `{"nodeIds":["n-check"],"depth":3}` または `{"paths":["src/order.js"]}`。パッチはP1のスキーマと同じ。
P3の新規インターフェースはすべて読み取り専用。本体はAIエージェントへの指示送信・コード生成・実行・コミットを自動で行わない。RC4の隔離パイロットは別スクリプト。P5ではブラウザ上の指示作成・検証・影響表示を廃止し、CLI／REST／MCPから利用する。

### 実ソースによる自己検証

```powershell
node scripts/verify-real-project.mjs
```

Graph Workbenchの実ソースを一時ディレクトリに複製して、手で指定した設計の4頂点・2直接呼出しを確認する。コピーのみに呼出し欠落を作り、検証が blocked になることを確認する。原本や実プロジェクトに変更を加えない。

## P4: Java解析・Windows実機対応

### Java

JDK 17以降の `java` がPATHに必要。実機検証はJDK 21。
JS/TSとJavaを同一の観測グラフへ収録できる。Javaだけの解析にはBabel不要。
指定した .java ファイルを一時ディレクトリへコピーし、JDKのコンパイラAPIで構文木とシンボルを解析する。注釈処理は無効、クラスパス/ソースパスは空のディレクトリ。プロジェクトの実行・Maven/Gradle起動・プロジェクトのバイトコード生成は行わない。
Javaのシンボルは原則として `package.Class#method(parameterTypes)`。オーバーロードを区別する。

- call：非仮想（static/private/final、final型、super呼出し）でコンパイラが解決した候補。
- dispatch-call：静的宣言先。仮想ディスパッチで実体が変わり得るため、直接呼出しの機械検証には使用しない。
- construct：解析範囲内の明示コンストラクター候補。
- unresolved-call：外部依存、未解析、型エラー、解決不能。解析エラーがある発呼/被呼ファイルの呼出しは保守的に未解決。
- 設計のcallがJavaのdispatch-callだけに対応する場合、比較に dispatch-candidate を返す。必要な直接呼出しを確認した扱いにはしない。

```powershell
node src/cli.mjs analyze --root $project --paths src
```

Spring BootのDI、MyBatisのSQL、Maven依存やクラスパス、外部クラス、動的ディスパッチの実体、実行順序、生成コードは対象外。Java構文解析失敗・型の解析エラーを分けて報告する。未知の言語にグラフを自動変換する処理系ではない。

### Windows実機検証

Node 24、JDK 21、既存のnpmキャッシュから通常Babel 7.29系を導入。Babelの新バージョンでESM import束縛を誤って除外する問題をP4で修正した。38回帰試験がすべて成功。
WindowsのGraphvizは検出されなかったため、内蔵簡易配置でEdge（デスクトップ/スマートフォン相当）を操作確認。独立のMCP SDKクライアントで読取ツール18個、実装指示生成・再検証・影響範囲を確認した。
通常のユーザーのCodex設定は変更せず、隔離したCODEX_HOMEで登録と一覧表示を検証。モデルによる推論・ツール呼出しは実施していない。
`scripts/verify-windows-integration.mjs` を同梱。外部テスト用ディレクトリに playwright-core と @modelcontextprotocol/sdk をインストールして実行する。プロダクトの追加依存ではない。

```powershell
node scripts/verify-windows-integration.mjs --client-dir ..\p4-integration
```

通常Codexへ登録する場合は、対象プロジェクトルートを明示して読み取り専用のMCPを登録する。以下はユーザーが通常のCODEX_HOMEに追加したい場合のみ実行する例:

```powershell
$mcp = Join-Path $PWD "src\mcp.mjs"
codex mcp add graph-workbench -- node $mcp --root $project
codex mcp list
```

書き込みを許可する場合は別途 --write を明示する。既存のAI・Git・テスト環境は変更しない。

### WASMUPとの連携方針

WASMUPの実プロジェクトの scripts を読み取り専用で解析し、20/20 ファイル、1,033 頂点、1,650 辺（371 直接呼出し候補、1,279 未解決）を抽出した。既存プロジェクトのソース・ビルド・設定は変更していない。
Graph Workbenchは設計・影響範囲・実装前の指示JSON・実装後の静的確認を担当し、WASMUPは既存のビルド/実行/サンドボックスの仕組みを担当する。独自処理系は作らない。
接続時はTask SHA-256、設計の意味ハッシュ、実行対象のコミット、実際に実行したコマンド・終了コード・ログへの参照を別のテスト証跡として関連付ける。WASMUPの既存実行機能をGraph Workbenchが自動起動する段階には達していない。許可した環境・コマンドだけ実行し、静的検証結果と実行結果を区別する。
