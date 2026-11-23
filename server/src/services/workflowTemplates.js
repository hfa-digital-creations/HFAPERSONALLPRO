// Ready-made workflows for the Automation menu's template gallery.
// Messages use {{variables}} from the trigger (see TRIGGER_EVENTS).
export const WORKFLOW_TEMPLATES = [
  {
    key: 'lead-welcome',
    category: 'Sales',
    name: 'Welcome every new lead on WhatsApp',
    description: 'Instant Tamil welcome message to the lead, and a heads-up to admins.',
    trigger_type: 'event',
    trigger_event: 'lead.created',
    conditions: [{ field: 'client.phone', op: 'is_not_empty', value: '' }],
    steps: [
      {
        type: 'send_whatsapp',
        config: {
          to: 'client',
          message: 'வணக்கம் {{client.name}}! HFA Digital Creations-ஐ தொடர்பு கொண்டதற்கு நன்றி 🙏 உங்களுக்கு என்ன தேவைன்னு சொல்லுங்க, உடனே help பண்றோம்.',
        },
      },
      { type: 'notify', config: { recipients: 'admins', title: 'New lead: {{client.name}}', body: 'Source: {{client.source}} · {{client.phone}}', link: '/crm' } },
    ],
  },
  {
    key: 'lead-ai-call',
    category: 'Sales',
    name: 'New lead → AI sales call link after 10 minutes',
    description: 'Gives the lead a moment, then sends a link to talk to the Tamil AI sales caller.',
    trigger_type: 'event',
    trigger_event: 'lead.created',
    conditions: [{ field: 'client.phone', op: 'is_not_empty', value: '' }],
    steps: [
      { type: 'delay', config: { amount: 10, unit: 'minutes' } },
      {
        type: 'send_call_link',
        config: {
          objective: 'First call with a new lead — understand the requirement and move to a quotation.',
          message: '{{client.name}}, உங்க requirement பத்தி 2 நிமிஷம் பேசலாமா? இந்த link-ஐ tap பண்ணுங்க, உடனே பேசலாம்: {{call.link}}',
        },
      },
    ],
  },
  {
    key: 'payment-thanks',
    category: 'Finance',
    name: 'Thank the client when a payment arrives',
    description: 'WhatsApp thank-you, CRM note, and a notification to admins.',
    trigger_type: 'event',
    trigger_event: 'payment.received',
    conditions: [],
    steps: [
      {
        type: 'send_whatsapp',
        config: {
          to: 'client',
          message: 'நன்றி {{client.name}}! Invoice {{invoice.invoice_number}}-க்கான {{invoice.total_amount_inr}} payment கிடைச்சுது ✅ உங்க work-ஐ உடனே ஆரம்பிக்கிறோம்.',
        },
      },
      { type: 'add_note', config: { content: 'Payment of {{invoice.total_amount_inr}} received for {{invoice.invoice_number}} — thank-you sent automatically.' } },
      { type: 'notify', config: { recipients: 'admins', title: '💰 {{invoice.total_amount_inr}} received', body: '{{client.name}} paid {{invoice.invoice_number}}', link: '/finance' } },
    ],
  },
  {
    key: 'invoice-reminder',
    category: 'Finance',
    name: 'Payment reminder 3 days after an invoice',
    description: 'If the invoice is still unpaid after 3 days, a polite WhatsApp reminder goes out.',
    trigger_type: 'event',
    trigger_event: 'invoice.created',
    conditions: [],
    steps: [
      { type: 'delay', config: { amount: 3, unit: 'days' } },
      {
        type: 'filter',
        config: {
          conditions: [
            { field: 'invoice.status', op: 'not_equals', value: 'paid' },
            { field: 'invoice.status', op: 'not_equals', value: 'cancelled' },
          ],
        },
      },
      {
        type: 'send_whatsapp',
        config: {
          to: 'client',
          message: 'Hi {{client.name}}, ஒரு சின்ன reminder — invoice {{invoice.invoice_number}} ({{invoice.total_amount_inr}}) இன்னும் pending-ஆ இருக்கு. ஏதாவது doubt இருந்தா சொல்லுங்க 🙂 {{invoice.payment_link_url}}',
        },
      },
    ],
  },
  {
    key: 'deal-winback',
    category: 'Sales',
    name: 'Win back a lost deal after 7 days',
    description: 'AI writes a personal, no-pressure follow-up a week after a deal is lost.',
    trigger_type: 'event',
    trigger_event: 'deal.lost',
    conditions: [],
    steps: [
      { type: 'delay', config: { amount: 7, unit: 'days' } },
      {
        type: 'ai_generate',
        config: {
          prompt:
            'Write a short, warm WhatsApp message in colloquial Tamil (Tanglish ok) to {{client.name}}, who decided not to go ahead with "{{deal.title}}" a week ago. No pressure, no fake offers — just check in, say we are happy to help whenever they are ready, and ask one light question about their plans. Max 2 sentences.',
        },
      },
      { type: 'send_whatsapp', config: { to: 'client', message: '{{last.output}}' } },
    ],
  },
  {
    key: 'call-callback',
    category: 'Sales',
    name: 'AI sales call wants a callback → alert the team',
    description: 'When the AI caller ends with a callback, the owner and admins get the summary and next step.',
    trigger_type: 'event',
    trigger_event: 'sales_call.completed',
    conditions: [{ field: 'event.outcome', op: 'equals', value: 'callback' }],
    steps: [
      { type: 'notify', config: { recipients: 'client_owner', title: 'Call {{client.name}} back', body: '{{event.nextStep}} — {{event.summary}}', link: '/sales-caller' } },
      { type: 'notify', config: { recipients: 'admins', title: 'Callback needed: {{client.name}}', body: '{{event.nextStep}}', link: '/sales-caller' } },
    ],
  },
  {
    key: 'daily-brief',
    category: 'Management',
    name: 'Daily 9 AM business brief',
    description: 'Every morning the AI summarises leads, deals, unpaid invoices and overdue tasks for admins.',
    trigger_type: 'schedule',
    schedule: { frequency: 'daily', time: '09:00' },
    conditions: [],
    steps: [
      {
        type: 'ai_generate',
        config: {
          prompt:
            'You are a sharp chief of staff. From this snapshot, write a 4-line morning brief for the CEO: what needs attention today (overdue invoices and tasks first), the biggest opportunity, and one recommended action. Plain text.\n\n{{business.snapshot}}',
        },
      },
      { type: 'notify', config: { recipients: 'admins', title: "Good morning — today's brief", body: '{{last.output}}', link: '/' } },
    ],
  },
  {
    key: 'project-review',
    category: 'Delivery',
    name: 'Ask for a review when a project completes',
    description: 'Thank the client, ask for a review, and note it in the CRM.',
    trigger_type: 'event',
    trigger_event: 'project.completed',
    conditions: [],
    steps: [
      {
        type: 'send_whatsapp',
        config: {
          to: 'client',
          message: '{{client.name}}, "{{project.name}}" complete ஆயிடுச்சு 🎉 எங்க கூட work பண்ணதுக்கு நன்றி! உங்க experience-ஐ ஒரு சின்ன review-ஆ share பண்ணா ரொம்ப help-ஆ இருக்கும் 🙏',
        },
      },
      { type: 'add_note', config: { content: 'Project "{{project.name}}" completed — review request sent.' } },
    ],
  },
  {
    key: 'urgent-task',
    category: 'Delivery',
    name: 'Urgent task → alert the assignee',
    description: 'Any new urgent task pings its assignee immediately.',
    trigger_type: 'event',
    trigger_event: 'task.created',
    conditions: [{ field: 'task.priority', op: 'equals', value: 'urgent' }],
    steps: [{ type: 'notify', config: { recipients: 'assignee', title: '🔥 Urgent: {{task.title}}', body: 'In {{project.name}}', link: '/projects' } }],
  },
  {
    key: 'employee-welcome',
    category: 'HR',
    name: 'Welcome email for new employees',
    description: 'Sends a welcome email the moment an employee is added.',
    trigger_type: 'event',
    trigger_event: 'employee.created',
    conditions: [{ field: 'employee.email', op: 'is_not_empty', value: '' }],
    steps: [
      {
        type: 'send_email',
        config: {
          to: '{{employee.email}}',
          subject: 'Welcome to the team, {{employee.name}}!',
          body: 'Hi {{employee.name}},\n\nWelcome aboard! We are excited to have you with us. Your manager will reach out with your first-week plan.\n\nCheers,\nHFA Digital Creations',
        },
      },
    ],
  },
];
