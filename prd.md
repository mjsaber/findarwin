# Product Goal
构建一个系统，可以集成多个银行，券商账号，获取balance，并进行合并，定时更新，并展示在一个界面上面。
# Core Module
## Data Model
1. User: 系统的用户，每个用户可以有多个Account。
2. Account: 银行，券商账号的抽象，存储plaid交互用的token。每个User可以有多个Account。
3. Family: 每个family可以有多个用户。
## Account Integration
1. integration api: 使用plaid api，支持集成Chase，BOA，Fidelity，Wealthfront，Robinhood的账户，通过让用户填写账号密码，获取plaid api返回的token，抽象成Account对象，记录下来。
2. balance api: 系统用token调用plaid api获取balance，返回account的balance
## Storage
1. data storage: 存储User，Account，Family的信息。现阶段使用本地数据库存储。
2. cache storage: 存储每个account的balance，定时更新。
# UI
1. Integration Page: 用户在界面上操作，填写账号密码，集成账户。
2. User Page: 配置User和Family的关系。
3. Show Page: 展示Family的balance，以及Family中每个User的balance。
# Tech Stack
1. Frontend: 根据需求帮我选择一个轻便现代的前端框架，支持响应式设计，能够快速开发出符合需求的界面。
2. Backend: Node.js
3. Database: SQLite
4. Hosting: localhost
